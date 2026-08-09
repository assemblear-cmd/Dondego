import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { errorHandler } from '@/lib/api-error';
import { requireOrganizer } from '@/lib/authz';
import { organizerBalances } from '@/lib/finance/ledger';
import { mobilePayoutRequest } from '@/lib/mobile/organizer';

// Account-wide payout screen. Requests are created per completed event from
// that event's finance screen (POST /api/organizer/payouts) and cancelled with
// DELETE /api/organizer/payouts/[id]; this endpoint is the read side only.

export async function GET() {
  try {
    const user = await requireOrganizer();

    const [balances, payouts, completedEvents] = await Promise.all([
      organizerBalances(user.id),
      prisma.payoutRequest.findMany({
        where: { organizerId: user.id },
        include: { event: { select: { title: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.event.findMany({
        where: { organizerId: user.id, status: 'COMPLETED' },
        select: { id: true, title: true },
        orderBy: { completedAt: 'desc' },
      }),
    ]);

    return NextResponse.json({
      balances,
      payouts: payouts.map(mobilePayoutRequest),
      completedEvents,
    });
  } catch (error) {
    return errorHandler(error);
  }
}
