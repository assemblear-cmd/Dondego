import { issueTicketsForOrder } from '@/lib/payments/finalize';

// issueTicketsForOrder turns order items into one Ticket row per seat. Free
// events name every seat, so the mapping from attendee names to seats is what
// matters here; paid seats keep falling back to the buyer.

type CreatedTicket = { attendeeName: string; ticketTypeId: string; token: string };

function fakeTx(existingTickets = 0) {
  const created: CreatedTicket[] = [];
  return {
    created,
    tx: {
      ticket: {
        count: vi.fn(async () => existingTickets),
        createMany: vi.fn(async ({ data }: { data: CreatedTicket[] }) => {
          created.push(...data);
          return { count: data.length };
        }),
      },
    },
  };
}

function order(items: Array<{ id: string; ticketTypeId: string; quantity: number }>) {
  return {
    id: 'order-1',
    buyerName: 'Ana Díaz',
    buyerEmail: 'ana@example.com',
    eventId: 'evt-1',
    userId: 'user-1',
    items,
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
describe('issueTicketsForOrder', () => {
  it('issues every seat under the buyer when no attendees are given', async () => {
    const { tx, created } = fakeTx();
    const count = await issueTicketsForOrder(
      tx as any,
      order([{ id: 'item-1', ticketTypeId: 'tt-1', quantity: 2 }]) as any
    );

    expect(count).toBe(2);
    expect(created.map((t) => t.attendeeName)).toEqual(['Ana Díaz', 'Ana Díaz']);
  });

  it('names each seat from the attendee list, in seat order', async () => {
    const { tx, created } = fakeTx();
    await issueTicketsForOrder(
      tx as any,
      order([{ id: 'item-1', ticketTypeId: 'tt-1', quantity: 3 }]) as any,
      new Map([['tt-1', ['Ana Díaz', 'Bruno Soto', 'Cata Pérez']]])
    );

    expect(created.map((t) => t.attendeeName)).toEqual(['Ana Díaz', 'Bruno Soto', 'Cata Pérez']);
  });

  it('keeps each ticket type on its own slice of names', async () => {
    const { tx, created } = fakeTx();
    await issueTicketsForOrder(
      tx as any,
      order([
        { id: 'item-1', ticketTypeId: 'tt-1', quantity: 1 },
        { id: 'item-2', ticketTypeId: 'tt-2', quantity: 2 },
      ]) as any,
      new Map([
        ['tt-1', ['Ana Díaz']],
        ['tt-2', ['Bruno Soto', 'Cata Pérez']],
      ])
    );

    expect(created).toEqual([
      expect.objectContaining({ ticketTypeId: 'tt-1', attendeeName: 'Ana Díaz' }),
      expect.objectContaining({ ticketTypeId: 'tt-2', attendeeName: 'Bruno Soto' }),
      expect.objectContaining({ ticketTypeId: 'tt-2', attendeeName: 'Cata Pérez' }),
    ]);
  });

  it('falls back to the buyer for a seat the list does not cover', async () => {
    const { tx, created } = fakeTx();
    await issueTicketsForOrder(
      tx as any,
      order([{ id: 'item-1', ticketTypeId: 'tt-1', quantity: 2 }]) as any,
      new Map([['tt-1', ['Bruno Soto']]])
    );

    expect(created.map((t) => t.attendeeName)).toEqual(['Bruno Soto', 'Ana Díaz']);
  });

  it('gives every ticket its own token', async () => {
    const { tx, created } = fakeTx();
    await issueTicketsForOrder(
      tx as any,
      order([{ id: 'item-1', ticketTypeId: 'tt-1', quantity: 3 }]) as any
    );

    expect(new Set(created.map((t) => t.token)).size).toBe(3);
  });

  it('does nothing when the order already has tickets', async () => {
    const { tx, created } = fakeTx(3);
    const count = await issueTicketsForOrder(
      tx as any,
      order([{ id: 'item-1', ticketTypeId: 'tt-1', quantity: 3 }]) as any
    );

    expect(count).toBe(0);
    expect(created).toEqual([]);
    expect(tx.ticket.createMany).not.toHaveBeenCalled();
  });
});
