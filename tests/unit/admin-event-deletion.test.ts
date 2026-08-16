const mocks = vi.hoisted(() => {
  const calls: string[] = [];
  const remove = (name: string) =>
    vi.fn(async () => {
      calls.push(name);
      return { count: 1 };
    });

  const tx = {
    event: {
      findUnique: vi.fn<() => Promise<{ id: string } | null>>(async () => ({ id: 'evt_1' })),
      delete: remove('event'),
    },
    eventLike: { deleteMany: remove('eventLike') },
    ticketScan: { deleteMany: remove('ticketScan') },
    ticket: { deleteMany: remove('ticket') },
    payment: { deleteMany: remove('payment') },
    orderItem: { deleteMany: remove('orderItem') },
    order: { deleteMany: remove('order') },
    ticketType: { deleteMany: remove('ticketType') },
    promotionOrderItem: { deleteMany: remove('promotionOrderItem') },
    homepageTilePlacement: { deleteMany: remove('homepageTilePlacement') },
    promotionOrder: { deleteMany: remove('promotionOrder') },
    ledgerTransaction: { deleteMany: remove('ledgerTransaction') },
    payoutRequest: { deleteMany: remove('payoutRequest') },
    eventScannerAccess: { deleteMany: remove('eventScannerAccess') },
    eventModerationLog: { deleteMany: remove('eventModerationLog') },
    eventDeletionRequest: { deleteMany: remove('eventDeletionRequest') },
  };
  const transaction = vi.fn(async (callback: (client: typeof tx) => unknown) => callback(tx));

  return { calls, tx, transaction };
});

vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: mocks.transaction } }));

import { permanentlyDeleteEvent } from '@/lib/admin/event-deletion';

describe('permanentlyDeleteEvent', () => {
  beforeEach(() => {
    mocks.calls.length = 0;
    mocks.transaction.mockClear();
    mocks.tx.event.findUnique.mockReset();
    mocks.tx.event.findUnique.mockResolvedValue({ id: 'evt_1' });
    for (const delegate of Object.values(mocks.tx)) {
      for (const operation of Object.values(delegate)) {
        if (operation !== mocks.tx.event.findUnique && 'mockClear' in operation) operation.mockClear();
      }
    }
  });

  it('deletes all event-owned records in foreign-key-safe order', async () => {
    await expect(permanentlyDeleteEvent('evt_1')).resolves.toBeUndefined();

    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.tx.eventLike.deleteMany).toHaveBeenCalledWith({
      where: { targetKey: 'event_evt_1' },
    });
    expect(mocks.tx.payment.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [{ order: { eventId: 'evt_1' } }, { promotionOrder: { eventId: 'evt_1' } }],
      },
    });
    expect(mocks.calls).toEqual([
      'eventLike',
      'ticketScan',
      'ticket',
      'payment',
      'orderItem',
      'order',
      'ticketType',
      'promotionOrderItem',
      'homepageTilePlacement',
      'promotionOrder',
      'ledgerTransaction',
      'payoutRequest',
      'eventScannerAccess',
      'eventModerationLog',
      // Approving an organizer's request runs this delete, so the request row
      // has to go before the event it points at.
      'eventDeletionRequest',
      'event',
    ]);
  });

  it('returns 404 without deleting anything when the event does not exist', async () => {
    mocks.tx.event.findUnique.mockResolvedValueOnce(null);

    await expect(permanentlyDeleteEvent('missing')).rejects.toEqual(
      expect.objectContaining({ statusCode: 404 })
    );
    expect(mocks.calls).toEqual([]);
  });
});
