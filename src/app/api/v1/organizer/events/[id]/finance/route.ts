import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { errorHandler } from '@/lib/api-error';
import { requireOrganizer, requireEventOwnership } from '@/lib/authz';
import { eventFinance } from '@/lib/finance/ledger';
import { mobilePayoutRequest } from '@/lib/mobile/organizer';

// Per-event money screen: the same counters, ledger tail and payout history the
// web finance page shows. `finance.availableClp` is the only thing that decides
// whether the app offers "Request payout" — and POST /api/organizer/payouts
// re-checks eligibility server-side regardless.

const LEDGER_PAGE_SIZE = 50;

export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await requireOrganizer();
    const event = await requireEventOwnership(params.id, user);

    const [finance, ledger, payouts] = await Promise.all([
      eventFinance(event.id),
      prisma.ledgerTransaction.findMany({
        where: { eventId: event.id, organizerId: event.organizerId },
        orderBy: { createdAt: 'desc' },
        take: LEDGER_PAGE_SIZE,
      }),
      prisma.payoutRequest.findMany({
        where: { eventId: event.id },
        orderBy: { createdAt: 'desc' },
        include: { event: { select: { title: true } } },
      }),
    ]);

    return NextResponse.json({
      eventId: event.id,
      eventTitle: event.title,
      eventStatus: event.status,
      finance,
      ledger: ledger.map((entry) => ({
        id: entry.id,
        type: entry.type,
        amountClp: entry.amountClp,
        description: entry.description ?? null,
        createdAt: entry.createdAt.toISOString(),
      })),
      payouts: payouts.map(mobilePayoutRequest),
    });
  } catch (error) {
    return errorHandler(error);
  }
}
