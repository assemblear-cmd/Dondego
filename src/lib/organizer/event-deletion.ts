import { prisma } from '@/lib/prisma';

// Deleting is for events that never became anything: a draft, a rejected
// submission, a listing put up by mistake. Once an event has orders, tickets,
// scans, a paid homepage tile, a promotion order, ledger entries or a payout
// request, it is a financial record — it gets cancelled or archived, and the
// archive screens keep showing the history.
//
// The database already enforces this (every relation below restricts deletes;
// ticket types, scanner-access grants and moderation logs cascade away). This
// helper is the readable half of the same rule, shared by the DELETE endpoint
// that enforces it and the organizer page that decides whether to offer the
// button at all — so the page never shows an action the API would reject.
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
