import { Prisma } from '@prisma/client';

// "Delete event" has two endings and the history picks which one. Nothing sold
// and nothing generated: the event goes. Anything attached: an admin decides.
const db = vi.hoisted(() => {
  const counts = {
    ticketType: 0,
    order: 0,
    ticket: 0,
    ticketScan: 0,
    homepageTilePlacement: 0,
    promotionOrder: 0,
    ledgerTransaction: 0,
    payoutRequest: 0,
  };
  return {
    counts,
    eventDelete: vi.fn(async () => ({ id: 'evt_1' })),
    requestFindFirst: vi.fn(async () => null as { id: string } | null),
    requestCreate: vi.fn(async () => ({ id: 'req_1' })),
  };
});

vi.mock('@/lib/prisma', () => {
  const count = (key: keyof typeof db.counts) => vi.fn(async () => db.counts[key]);
  return {
    prisma: {
      ticketType: { count: count('ticketType') },
      order: { count: count('order') },
      ticket: { count: count('ticket') },
      ticketScan: { count: count('ticketScan') },
      homepageTilePlacement: { count: count('homepageTilePlacement') },
      promotionOrder: { count: count('promotionOrder') },
      ledgerTransaction: { count: count('ledgerTransaction') },
      payoutRequest: { count: count('payoutRequest') },
      event: { delete: db.eventDelete },
      eventDeletionRequest: { findFirst: db.requestFindFirst, create: db.requestCreate },
    },
  };
});

import { requestEventDeletion } from '@/lib/organizer/event-deletion';

const INPUT = { eventId: 'evt_1', userId: 'usr_1' };

describe('requestEventDeletion', () => {
  beforeEach(() => {
    for (const key of Object.keys(db.counts) as (keyof typeof db.counts)[]) db.counts[key] = 0;
    db.eventDelete.mockClear();
    db.eventDelete.mockResolvedValue({ id: 'evt_1' });
    db.requestFindFirst.mockClear();
    db.requestFindFirst.mockResolvedValue(null);
    db.requestCreate.mockClear();
  });

  it('deletes an event nobody has bought into, without troubling an admin', async () => {
    await expect(requestEventDeletion(INPUT)).resolves.toBe('deleted');

    expect(db.eventDelete).toHaveBeenCalledWith({ where: { id: 'evt_1' } });
    expect(db.requestCreate).not.toHaveBeenCalled();
  });

  it('files a request instead once a ticket has been generated', async () => {
    db.counts.ticket = 1;

    await expect(requestEventDeletion({ ...INPUT, reason: '  wrong date  ' })).resolves.toBe(
      'requested'
    );

    expect(db.eventDelete).not.toHaveBeenCalled();
    expect(db.requestCreate).toHaveBeenCalledWith({
      data: { eventId: 'evt_1', requestedById: 'usr_1', reason: 'wrong date' },
    });
  });

  it('files a request when a ticket type merely claims a sale', async () => {
    // `sold` is a counter kept alongside the orders, and the console shows it —
    // an event claiming sales must not be deletable underneath.
    db.counts.ticketType = 1;

    await expect(requestEventDeletion(INPUT)).resolves.toBe('requested');
    expect(db.eventDelete).not.toHaveBeenCalled();
  });

  it('does not give the admin a second row for the same event', async () => {
    db.counts.order = 1;
    db.requestFindFirst.mockResolvedValue({ id: 'req_1' });

    await expect(requestEventDeletion(INPUT)).resolves.toBe('already-requested');
    expect(db.requestCreate).not.toHaveBeenCalled();
  });

  it('falls back to a request when a sale lands mid-delete', async () => {
    // The counts said the event was empty, but the foreign key is the real
    // guard. The organizer still wanted it gone, so this becomes a request
    // rather than a 500.
    db.eventDelete.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('FK violation', {
        code: 'P2003',
        clientVersion: 'test',
      })
    );

    await expect(requestEventDeletion(INPUT)).resolves.toBe('requested');
    expect(db.requestCreate).toHaveBeenCalledOnce();
  });

  it('lets an unexpected database error surface instead of swallowing it', async () => {
    db.eventDelete.mockRejectedValueOnce(new Error('connection lost'));

    await expect(requestEventDeletion(INPUT)).rejects.toThrow('connection lost');
    expect(db.requestCreate).not.toHaveBeenCalled();
  });
});
