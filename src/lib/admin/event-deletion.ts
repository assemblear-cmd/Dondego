import { ApiError } from '@/lib/api-error';
import { prisma } from '@/lib/prisma';

/**
 * Permanently removes an event and every database record whose history belongs
 * to it. This is intentionally admin-only at the route layer; organizers use
 * the guarded deletion flow that preserves financial history.
 *
 * Keep the deletes in dependency order. Most financial relations deliberately
 * use restrictive foreign keys, so a plain `event.delete()` cannot silently
 * erase orders or accounting records. The interactive transaction makes the
 * operation all-or-nothing.
 */
export async function permanentlyDeleteEvent(eventId: string): Promise<void> {
  return prisma.$transaction(
    async (tx) => {
      const event = await tx.event.findUnique({
        where: { id: eventId },
        select: { id: true },
      });
      if (!event) throw new ApiError(404, 'Event not found.');

      // Likes use the mobile wire id rather than a foreign key.
      await tx.eventLike.deleteMany({ where: { targetKey: `event_${eventId}` } });

      // TicketScan restricts Ticket deletion, while Ticket restricts orders,
      // order items and ticket types. Remove the leaves first.
      await tx.ticketScan.deleteMany({ where: { eventId } });
      await tx.ticket.deleteMany({ where: { eventId } });

      // Payments point at both ticket orders and promotion orders.
      await tx.payment.deleteMany({
        where: {
          OR: [{ order: { eventId } }, { promotionOrder: { eventId } }],
        },
      });

      await tx.orderItem.deleteMany({ where: { order: { eventId } } });
      await tx.order.deleteMany({ where: { eventId } });
      await tx.ticketType.deleteMany({ where: { eventId } });

      // A promotion item can hold the one-to-one reference to a homepage
      // placement, so it must go before the placement and its parent order.
      await tx.promotionOrderItem.deleteMany({ where: { order: { eventId } } });
      await tx.homepageTilePlacement.deleteMany({ where: { eventId } });
      await tx.promotionOrder.deleteMany({ where: { eventId } });

      // Ledger rows may be connected through the event, the event's payout, or
      // both. Delete both shapes before deleting payout requests.
      await tx.ledgerTransaction.deleteMany({
        where: {
          OR: [{ eventId }, { payoutRequest: { eventId } }],
        },
      });
      await tx.payoutRequest.deleteMany({ where: { eventId } });

      await tx.eventScannerAccess.deleteMany({ where: { eventId } });
      await tx.eventModerationLog.deleteMany({ where: { eventId } });
      // Approving an organizer's request lands here, so the request that asked
      // for this delete is removed by it.
      await tx.eventDeletionRequest.deleteMany({ where: { eventId } });
      await tx.event.delete({ where: { id: eventId } });

    },
    // Large paid events can have many ticket and scan rows; do not let Prisma's
    // five-second interactive-transaction default interrupt a valid cleanup.
    { timeout: 30_000 }
  );
}
