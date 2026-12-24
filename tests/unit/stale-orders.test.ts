// Orders left PENDING after their checkout is over hold their seats until
// something cancels them. The sweep cancels only those whose Stripe session
// expired (or never started), and never one Stripe is still collecting for.
const { db } = vi.hoisted(() => {
  type PaymentRow = {
    id: string;
    kind: 'TICKET_ORDER';
    status: string;
    createdAt: Date;
    providerSessionId: string | null;
    orderId: string;
  };
  return {
    db: {
      payments: [] as PaymentRow[],
      orders: new Map<string, { status: string; ticketTypeId: string; quantity: number }>(),
      sold: new Map<string, number>(),
    },
  };
});

vi.mock('@/lib/prisma', () => {
  const orderOf = (payment: (typeof db.payments)[number]) => {
    const order = db.orders.get(payment.orderId)!;
    return {
      id: payment.orderId,
      status: order.status,
      eventId: 'evt_1',
      items: [{ ticketTypeId: order.ticketTypeId, quantity: order.quantity }],
      event: { id: 'evt_1', organizerId: 'usr_org' },
    };
  };
  const tx = {
    payment: {
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; status: string };
        data: { status: string };
      }) => {
        const payment = db.payments.find((p) => p.id === where.id && p.status === where.status);
        if (!payment) return { count: 0 };
        payment.status = data.status;
        return { count: 1 };
      },
    },
    order: {
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; status: string };
        data: { status: string };
      }) => {
        const order = db.orders.get(where.id);
        if (!order || order.status !== where.status) return { count: 0 };
        order.status = data.status;
        return { count: 1 };
      },
    },
    ticketType: {
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { sold: { decrement: number } };
      }) => {
        db.sold.set(where.id, (db.sold.get(where.id) ?? 0) - data.sold.decrement);
        return {};
      },
    },
  };
  return {
    prisma: {
      payment: {
        findMany: async ({
          where,
          take,
        }: {
          where: { status: string; createdAt: { lt: Date } };
          take: number;
        }) =>
          db.payments
            .filter((p) => p.status === where.status && p.createdAt < where.createdAt.lt)
            .slice(0, take)
            .map(({ id, providerSessionId }) => ({ id, providerSessionId })),
        findUnique: async ({ where }: { where: { id: string } }) => {
          const payment = db.payments.find((p) => p.id === where.id);
          return payment ? { ...payment, order: orderOf(payment), promotionOrder: null } : null;
        },
      },
      $transaction: async (work: (client: typeof tx) => Promise<unknown>) => work(tx),
    },
  };
});

import { expireStalePayments, staleSessionVerdict } from '@/lib/payments/stale-orders';

const NOW = new Date('2026-12-21T12:00:00Z');
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 60 * 60 * 1000);

function seed(id: string, sessionId: string | null, createdAt: Date) {
  db.payments.push({
    id,
    kind: 'TICKET_ORDER',
    status: 'PENDING',
    createdAt,
    providerSessionId: sessionId,
    orderId: `ord_${id}`,
  });
  db.orders.set(`ord_${id}`, { status: 'PENDING', ticketTypeId: `tt_${id}`, quantity: 2 });
  db.sold.set(`tt_${id}`, 2);
}

type Snapshot = {
  status: 'open' | 'complete' | 'expired';
  payment_status: 'paid' | 'unpaid' | 'no_payment_required';
};

const SESSIONS: Record<string, Snapshot> = {
  cs_expired: { status: 'expired', payment_status: 'unpaid' },
  cs_clearing: { status: 'complete', payment_status: 'unpaid' },
  cs_paid: { status: 'complete', payment_status: 'paid' },
  cs_open: { status: 'open', payment_status: 'unpaid' },
};

const retrieveSession = vi.fn(async (sessionId: string): Promise<Snapshot | null> => {
  if (sessionId === 'cs_unreadable') throw new Error('Stripe is down');
  return SESSIONS[sessionId] ?? null;
});

beforeEach(() => {
  db.payments.length = 0;
  db.orders.clear();
  db.sold.clear();
  retrieveSession.mockClear();
});

describe('which long-pending payments are cancelled', () => {
  it('cancels only when Stripe expired the session or none was ever started', () => {
    expect(staleSessionVerdict({ status: 'expired', payment_status: 'unpaid' })).toBe('cancel');
    expect(staleSessionVerdict(null)).toBe('cancel');
    expect(staleSessionVerdict({ status: 'complete', payment_status: 'unpaid' })).toBe('keep');
    expect(staleSessionVerdict({ status: 'complete', payment_status: 'paid' })).toBe('keep');
    expect(staleSessionVerdict({ status: 'open', payment_status: 'unpaid' })).toBe('keep');
  });
});

describe('the sweep', () => {
  it('cancels an order whose session expired and frees its seats', async () => {
    seed('p1', 'cs_expired', hoursAgo(3));

    const result = await expireStalePayments({ now: NOW, retrieveSession });

    expect(result).toMatchObject({ checked: 1, cancelled: 1 });
    expect(db.payments[0].status).toBe('CANCELLED');
    expect(db.orders.get('ord_p1')?.status).toBe('CANCELLED');
    expect(db.sold.get('tt_p1')).toBe(0);
  });

  it('leaves alone an order whose delayed payment is still clearing', async () => {
    seed('p2', 'cs_clearing', hoursAgo(30));

    const result = await expireStalePayments({ now: NOW, retrieveSession });

    expect(result).toMatchObject({ checked: 1, cancelled: 0, kept: 1 });
    expect(db.payments[0].status).toBe('PENDING');
    expect(db.orders.get('ord_p2')?.status).toBe('PENDING');
    expect(db.sold.get('tt_p2')).toBe(2);
  });

  it('leaves alone a paid session whose completion webhook is still to come', async () => {
    seed('p3', 'cs_paid', hoursAgo(3));

    await expireStalePayments({ now: NOW, retrieveSession });

    expect(db.orders.get('ord_p3')?.status).toBe('PENDING');
  });

  it('cancels an order whose session never started', async () => {
    seed('p4', null, hoursAgo(3));

    const result = await expireStalePayments({ now: NOW, retrieveSession });

    expect(result.cancelled).toBe(1);
    expect(retrieveSession).not.toHaveBeenCalled();
  });

  it('does not look at an order that is still young', async () => {
    seed('p5', 'cs_open', hoursAgo(0.25));

    const result = await expireStalePayments({ now: NOW, retrieveSession });

    expect(result.checked).toBe(0);
    expect(db.orders.get('ord_p5')?.status).toBe('PENDING');
  });

  it('skips a payment whose session cannot be read, to try again next run', async () => {
    seed('p6', 'cs_unreadable', hoursAgo(3));

    const result = await expireStalePayments({ now: NOW, retrieveSession });

    expect(result).toMatchObject({ checked: 1, skipped: 1, cancelled: 0 });
    expect(db.orders.get('ord_p6')?.status).toBe('PENDING');
  });

  it('frees nothing when the payment completed between the query and the cancel', async () => {
    seed('p7', 'cs_expired', hoursAgo(3));
    retrieveSession.mockImplementationOnce(async () => {
      // The completion webhook commits while the sweep is asking Stripe.
      db.payments[0].status = 'PAID';
      db.orders.get('ord_p7')!.status = 'PAID';
      return { status: 'expired', payment_status: 'unpaid' };
    });

    const result = await expireStalePayments({ now: NOW, retrieveSession });

    expect(result.cancelled).toBe(0);
    expect(db.orders.get('ord_p7')?.status).toBe('PAID');
    expect(db.sold.get('tt_p7')).toBe(2);
  });
});
