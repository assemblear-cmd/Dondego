// Stripe raises charge.refunded for a partial refund exactly as it does for a
// full one. Treating the two alike voided whole orders — every ticket
// cancelled, every seat back on sale, the organizer debited the full net —
// after a buyer was handed back a fraction of what they paid.

type LedgerRow = {
  orderId: string;
  type: string;
  amountClp: number;
  idempotencyKey: string;
};

/* eslint-disable @typescript-eslint/no-explicit-any */
const mocks = vi.hoisted(() => {
  const state = {
    payment: null as any,
    orderStatus: 'PAID',
    ledger: [] as LedgerRow[],
  };

  const tx = {
    payment: {
      update: vi.fn(async ({ data }: any) => {
        state.payment.status = data.status;
        return state.payment;
      }),
    },
    order: {
      updateMany: vi.fn(async ({ where, data }: any) => {
        const matched = where.status.in.includes(state.orderStatus);
        if (matched) state.orderStatus = data.status;
        return { count: matched ? 1 : 0 };
      }),
    },
    ticket: { updateMany: vi.fn(async () => ({ count: 2 })) },
    ticketType: { update: vi.fn(async () => ({})) },
    ledgerTransaction: {
      aggregate: vi.fn(async ({ where }: any) => ({
        _sum: {
          amountClp: state.ledger
            .filter((row) => row.orderId === where.orderId && row.type === where.type)
            .reduce((total, row) => total + row.amountClp, 0),
        },
      })),
      // Mirrors the unique constraint on idempotencyKey that backs
      // skipDuplicates in Postgres.
      createMany: vi.fn(async ({ data }: { data: LedgerRow[] }) => {
        const fresh = data.filter(
          (row) => !state.ledger.some((seen) => seen.idempotencyKey === row.idempotencyKey)
        );
        state.ledger.push(...fresh);
        return { count: fresh.length };
      }),
    },
  };

  return {
    state,
    tx,
    findFirst: vi.fn(async () => state.payment),
    transaction: vi.fn(async (callback: (client: typeof tx) => unknown) => callback(tx)),
  };
});

vi.mock('@/lib/prisma', () => ({
  prisma: { payment: { findFirst: mocks.findFirst }, $transaction: mocks.transaction },
}));

import { handleChargeRefunded, resolveRefund } from '@/lib/payments/finalize';
import { splitGross } from '@/lib/finance/commission';

const CHARGED = 100_000; // CLP — two seats at 50.000

function payment(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pay_1',
    kind: 'TICKET_ORDER',
    status: 'PAID',
    amountCents: CHARGED,
    order: {
      id: 'ord_1',
      totalCents: CHARGED,
      currency: 'CLP',
      eventId: 'evt_1',
      items: [{ id: 'item_1', ticketTypeId: 'tt_1', quantity: 2 }],
      event: { id: 'evt_1', organizerId: 'org_1' },
    },
    ...overrides,
  };
}

/** Signed CLP already debited from the organizer for this order. */
function debited() {
  return mocks.state.ledger.reduce((total, row) => total + row.amountClp, 0);
}

describe('resolveRefund', () => {
  it('calls a refund of the whole charge full', () => {
    expect(resolveRefund(CHARGED, CHARGED)).toEqual({ isFull: true, refundedMinor: CHARGED });
  });

  it('calls anything less than the charge partial', () => {
    expect(resolveRefund(30_000, CHARGED)).toEqual({ isFull: false, refundedMinor: 30_000 });
    expect(resolveRefund(CHARGED - 1, CHARGED).isFull).toBe(false);
  });

  it('clamps the refund to what was actually charged', () => {
    expect(resolveRefund(CHARGED * 2, CHARGED)).toEqual({ isFull: true, refundedMinor: CHARGED });
    expect(resolveRefund(-500, CHARGED)).toEqual({ isFull: false, refundedMinor: 0 });
  });

  it('never calls a zero charge fully refunded', () => {
    // A free order has no Stripe charge behind it; nothing to void.
    expect(resolveRefund(0, 0)).toEqual({ isFull: false, refundedMinor: 0 });
  });
});

describe('handleChargeRefunded', () => {
  beforeEach(() => {
    mocks.state.payment = payment();
    mocks.state.orderStatus = 'PAID';
    mocks.state.ledger.length = 0;
    for (const delegate of Object.values(mocks.tx)) {
      for (const operation of Object.values(delegate)) operation.mockClear();
    }
    mocks.transaction.mockClear();
  });

  it('leaves the tickets valid and the seats sold on a partial refund', async () => {
    await handleChargeRefunded('pi_1', 30_000);

    expect(mocks.state.orderStatus).toBe('PAID');
    expect(mocks.tx.ticket.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.ticketType.update).not.toHaveBeenCalled();
    expect(mocks.state.payment.status).toBe('PARTIALLY_REFUNDED');
  });

  it('debits the organizer only for the refunded portion', async () => {
    await handleChargeRefunded('pi_1', 30_000);

    expect(debited()).toBe(-splitGross(30_000).netClp);
    expect(debited()).toBe(-27_000);
  });

  it('voids the order, the tickets and the seats on a full refund', async () => {
    await handleChargeRefunded('pi_1', CHARGED);

    expect(mocks.state.orderStatus).toBe('REFUNDED');
    expect(mocks.state.payment.status).toBe('REFUNDED');
    expect(mocks.tx.ticket.updateMany).toHaveBeenCalledWith({
      where: { orderId: 'ord_1', status: { in: ['ISSUED', 'CHECKED_IN'] } },
      data: { status: 'REFUNDED' },
    });
    expect(mocks.tx.ticketType.update).toHaveBeenCalledWith({
      where: { id: 'tt_1' },
      data: { sold: { decrement: 2 } },
    });
    expect(debited()).toBe(-splitGross(CHARGED).netClp);
  });

  it('debits only the difference when a second partial refund follows', async () => {
    await handleChargeRefunded('pi_1', 30_000);
    // Stripe reports amount_refunded cumulatively: 30.000, then another 20.000.
    await handleChargeRefunded('pi_1', 50_000);

    expect(mocks.state.ledger.map((row) => row.amountClp)).toEqual([-27_000, -18_000]);
    expect(debited()).toBe(-splitGross(50_000).netClp);
  });

  it('debits nothing when the same refund is redelivered', async () => {
    await handleChargeRefunded('pi_1', 30_000);
    await handleChargeRefunded('pi_1', 30_000);

    expect(mocks.state.ledger).toHaveLength(1);
    expect(debited()).toBe(-27_000);
  });

  it('reverses only the remainder when a full refund follows a partial one', async () => {
    await handleChargeRefunded('pi_1', 30_000);
    await handleChargeRefunded('pi_1', CHARGED);

    // Exactly the net the sale credited — no more, no less.
    expect(debited()).toBe(-splitGross(CHARGED).netClp);
    expect(mocks.state.orderStatus).toBe('REFUNDED');
  });

  it('ignores a payment already fully refunded', async () => {
    mocks.state.payment = payment({ status: 'REFUNDED' });

    await handleChargeRefunded('pi_1', CHARGED);

    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
