// Two moves on one payout at the same moment. Each move reads the payout,
// checks the status, and writes — and if the write is not conditional on the
// status it checked, both get through, each posting its own ledger entries.
const { row, ledger, findUnique, requireAdmin } = vi.hoisted(() => ({
  row: { status: 'APPROVED' as string },
  ledger: [] as Array<{ type: string; amountClp: number; idempotencyKey: string }>,
  findUnique: vi.fn(),
  requireAdmin: vi.fn(),
}));

const PAYOUT = { id: 'pay_1', organizerId: 'usr_org', eventId: 'evt_1', amountClp: 90000 };

vi.mock('@/lib/authz', () => ({ requireAdmin }));
vi.mock('@/lib/prisma', () => {
  const tx = {
    payoutRequest: {
      // Like a row-locked UPDATE ... WHERE: evaluated against the row as it is
      // now, with no await in between.
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; status: { in: string[] } };
        data: { status: string };
      }) => {
        if (where.id !== 'pay_1' || !where.status.in.includes(row.status)) return { count: 0 };
        row.status = data.status;
        return { count: 1 };
      },
      // An unconditional write, for code that does not ask.
      update: async ({ data }: { data: { status: string } }) => {
        row.status = data.status;
        return { status: row.status };
      },
    },
    ledgerTransaction: {
      createMany: async ({
        data,
      }: {
        data: Array<{ type: string; amountClp: number; idempotencyKey: string }>;
      }) => {
        for (const entry of data) {
          if (!ledger.some((posted) => posted.idempotencyKey === entry.idempotencyKey)) {
            ledger.push(entry);
          }
        }
        return { count: data.length };
      },
    },
  };
  return {
    prisma: {
      payoutRequest: { findUnique },
      $transaction: async (work: (client: typeof tx) => Promise<unknown>) => work(tx),
    },
  };
});

import type { NextRequest } from 'next/server';
import { PATCH } from '@/app/api/admin/payouts/[id]/route';

const act = (action: string) =>
  PATCH({ json: async () => ({ action }) } as unknown as NextRequest, {
    params: Promise.resolve({ id: 'pay_1' }),
  });

const balanceEffect = () => ledger.reduce((sum, entry) => sum + entry.amountClp, 0);

beforeEach(() => {
  row.status = 'APPROVED';
  ledger.length = 0;
  findUnique.mockReset().mockImplementation(async () => ({ ...PAYOUT, status: row.status }));
  requireAdmin.mockReset().mockResolvedValue({ id: 'usr_admin', role: 'admin' });
});

describe('admin payout moves', () => {
  it('lets only one of two simultaneous "mark as paid" clicks through', async () => {
    const statuses = (await Promise.all([act('mark_paid'), act('mark_paid')])).map((r) => r.status);

    expect(statuses.sort()).toEqual([200, 409]);
    expect(row.status).toBe('PAID');
    expect(ledger.map((entry) => entry.type).sort()).toEqual(['PAYOUT_PAID', 'PAYOUT_RELEASE']);
  });

  it('settles a reject racing a "mark as paid" to one outcome with matching entries', async () => {
    const [reject, paid] = await Promise.all([act('reject'), act('mark_paid')]);

    expect([reject.status, paid.status].sort()).toEqual([200, 409]);
    if (row.status === 'REJECTED') {
      // The hold went back to the balance and nothing was paid out.
      expect(ledger.map((entry) => entry.type)).toEqual(['PAYOUT_RELEASE']);
      expect(balanceEffect()).toBe(90000);
    } else {
      expect(row.status).toBe('PAID');
      expect(ledger.map((entry) => entry.type).sort()).toEqual(['PAYOUT_PAID', 'PAYOUT_RELEASE']);
      expect(balanceEffect()).toBe(0);
    }
  });

  it('refuses to approve a payout the organizer cancelled after the admin loaded it', async () => {
    row.status = 'PENDING';
    // The admin's request reads PENDING; the organizer's cancellation commits
    // right after that read.
    findUnique.mockImplementationOnce(async () => {
      const seen = { ...PAYOUT, status: row.status };
      row.status = 'CANCELLED';
      return seen;
    });

    const response = await act('approve');

    expect(response.status).toBe(409);
    expect(row.status).toBe('CANCELLED');
  });

  it('still refuses a move the status it last saw does not allow', async () => {
    row.status = 'PAID';

    const response = await act('reject');

    expect(response.status).toBe(400);
    expect(ledger).toHaveLength(0);
  });
});
