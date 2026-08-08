import { NextRequest, NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/cron-auth';
import { PENDING_TICKET_EMAIL_BATCH, sendPendingTicketEmails } from '@/lib/email/ticket-delivery';

// Protected cron target that re-sends ticket emails which never left: mail was
// unconfigured when the ticket was issued, or the provider was down at that
// moment. Issuing already mails on the spot, so this only closes the gap — and
// it is idempotent, because delivered tickets carry `emailSentAt`.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function parseLimit(value: string | null): number | undefined {
  if (value == null) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) return undefined;
  return Math.min(Math.floor(parsed), PENDING_TICKET_EMAIL_BATCH);
}

export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const startedAt = new Date().toISOString();
    const result = await sendPendingTicketEmails({
      limit: parseLimit(req.nextUrl.searchParams.get('limit')),
    });

    return NextResponse.json({
      startedAt,
      finishedAt: new Date().toISOString(),
      result,
    });
  } catch (error) {
    console.error('Ticket email sweep failed:', error);
    return NextResponse.json({ error: 'Ticket email sweep failed.' }, { status: 500 });
  }
}
