import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { errorHandler } from '@/lib/api-error';
import { requireOrganizer } from '@/lib/authz';
import { organizerBalances } from '@/lib/finance/ledger';
import { mobileOrganizerEvent, mobilePayoutRequest } from '@/lib/mobile/organizer';

// Organizer dashboard for the app — the same six queries the web dashboard
// Server Component runs (src/app/organizer/page.tsx). Balances always come
// from the ledger; nothing financial is ever computed on the device.

export async function GET() {
  try {
    const user = await requireOrganizer();

    const [events, soldTickets, checkedInTickets, balances, payouts, promoOrders] =
      await Promise.all([
        prisma.event.findMany({
          where: { organizerId: user.id },
          select: { id: true, title: true, status: true, startsAt: true, coverImage: true },
          orderBy: { createdAt: 'desc' },
          take: 6,
        }),
        prisma.ticket.count({
          where: { event: { organizerId: user.id }, status: { in: ['ISSUED', 'CHECKED_IN'] } },
        }),
        prisma.ticket.count({
          where: { event: { organizerId: user.id }, status: 'CHECKED_IN' },
        }),
        organizerBalances(user.id),
        prisma.payoutRequest.findMany({
          where: { organizerId: user.id },
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: { event: { select: { title: true } } },
        }),
        prisma.promotionOrder.findMany({
          where: { organizerId: user.id },
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: { event: { select: { title: true } }, items: { select: { id: true } } },
        }),
      ]);

    return NextResponse.json({
      balances,
      soldTickets,
      checkedInTickets,
      events: events.map(mobileOrganizerEvent),
      payouts: payouts.map(mobilePayoutRequest),
      promotionOrders: promoOrders.map((order) => ({
        id: order.id,
        eventTitle: order.event.title,
        itemCount: order.items.length,
        totalClp: order.totalClp,
        status: order.status,
        createdAt: order.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return errorHandler(error);
  }
}
