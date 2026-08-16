import { Prisma } from '@prisma/client';
import { ApiError } from '@/lib/api-error';
import { prisma } from '@/lib/prisma';

// Deleting outright is for events that never became anything: a draft, a
// rejected submission, a listing put up by mistake. Once an event has orders,
// tickets, scans, a paid homepage tile, a promotion order, ledger entries or a
// payout request, it is a financial record — the organizer can ask for it to be
// removed (see `requestEventDeletion`), but an admin makes the call.
//
// The database already enforces this (every relation below restricts deletes;
// ticket types, scanner-access grants and moderation logs cascade away). This
// helper is the readable half of the same rule, shared by the DELETE endpoint
// that enforces it and the organizer page that decides which of the two buttons
// to offer — so the page never shows an action the API would reject.
export async function eventHasHistory(eventId: string): Promise<boolean> {
  const [soldTiers, orders, tickets, scans, placements, promotions, ledgerEntries, payouts] =
    await Promise.all([
      // `sold` is a counter on the ticket type, kept alongside the Order rows
      // rather than derived from them. Trust it too: the organizer screen shows
      // "N tickets sold" from this number, and an event that claims sales must
      // not offer a delete button underneath.
      prisma.ticketType.count({ where: { eventId, sold: { gt: 0 } } }),
      prisma.order.count({ where: { eventId } }),
      prisma.ticket.count({ where: { eventId } }),
      prisma.ticketScan.count({ where: { eventId } }),
      prisma.homepageTilePlacement.count({ where: { eventId } }),
      prisma.promotionOrder.count({ where: { eventId } }),
      prisma.ledgerTransaction.count({ where: { eventId } }),
      prisma.payoutRequest.count({ where: { eventId } }),
    ]);

  return Boolean(
    soldTiers || orders || tickets || scans || placements || promotions || ledgerEntries || payouts
  );
}

/** The open request for this event, if the organizer has already filed one. */
export function pendingDeletionRequest(eventId: string) {
  return prisma.eventDeletionRequest.findFirst({
    where: { eventId, status: 'PENDING' },
    orderBy: { createdAt: 'desc' },
  });
}

export type DeletionOutcome = 'deleted' | 'requested' | 'already-requested';

/**
 * "Delete event", as the organizer sees it — one action with two endings.
 *
 * Nothing sold and nothing generated: the event is only a listing, so it goes
 * immediately. Anything attached: the event is an accounting record, so this
 * files a request and the admin queue decides. Either way the organizer presses
 * one button; the history is what picks the branch, not the UI.
 */
export async function requestEventDeletion({
  eventId,
  userId,
  reason,
}: {
  eventId: string;
  userId: string;
  reason?: string;
}): Promise<DeletionOutcome> {
  if (!(await eventHasHistory(eventId))) {
    try {
      await prisma.event.delete({ where: { id: eventId } });
      return 'deleted';
    } catch (error) {
      // A sale can land between the count above and this delete. The foreign
      // key is the real guard, so fall through to the request instead of
      // 500-ing — the organizer still wanted the event gone.
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        !['P2003', 'P2014'].includes(error.code)
      ) {
        throw error;
      }
    }
  }

  // One open request per event: pressing the button twice must not give the
  // admin two rows to decide on.
  if (await pendingDeletionRequest(eventId)) return 'already-requested';

  await prisma.eventDeletionRequest.create({
    data: { eventId, requestedById: userId, reason: reason?.trim() || null },
  });
  return 'requested';
}

/**
 * Admin-side guard: the request must still be open. Kept next to the organizer
 * half so both ends of the flow read the same rule.
 */
export async function requireOpenDeletionRequest(requestId: string) {
  const request = await prisma.eventDeletionRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new ApiError(404, 'Deletion request not found.');
  if (request.status !== 'PENDING') {
    throw new ApiError(400, `This request was already ${request.status.toLowerCase()}.`);
  }
  return request;
}
