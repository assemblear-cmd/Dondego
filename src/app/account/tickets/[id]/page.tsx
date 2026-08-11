import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { eventLocationLine } from '@/lib/event-display';
import { qrPayloadForToken } from '@/lib/tickets/tokens';
import { formatDateTime } from '@/lib/format';
import { Card, Container } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { TicketScreenAwake } from '@/components/tickets/TicketScreenAwake';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy, ticketStateWord } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

// The QR encodes only the random ticket token (no personal data); staff scan
// it in the in-app scanner, which verifies against the DB server-side. Every
// live ticket has one, free events included — the paid scanner add-on decides
// whether the door can scan it, not whether the ticket exists.
export default async function TicketDetailPage({ params }: { params: { id: string } }) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?redirect=/account/tickets/${params.id}`);

  const locale = getLocale();
  const t = getOrganizerCopy(locale);

  const ticket = await prisma.ticket.findUnique({
    where: { id: params.id },
    include: {
      event: {
        select: {
          title: true,
          startsAt: true,
          venue: true,
          address: true,
          city: true,
        },
      },
      ticketType: { select: { name: true } },
      order: { select: { buyerEmail: true, userId: true } },
    },
  });
  if (!ticket) notFound();

  const owns =
    ticket.ownerUserId === user.id ||
    ticket.order.userId === user.id ||
    ticket.order.buyerEmail.toLowerCase() === user.email.toLowerCase() ||
    user.role === 'admin';
  if (!owns) notFound();

  const live = ticket.status === 'ISSUED' || ticket.status === 'CHECKED_IN';
  const qrSvg = live
    ? await QRCode.toString(qrPayloadForToken(ticket.token), {
        type: 'svg',
        // Q (25%) over M (15%): a ticket QR is read off a scratched,
        // half-reflective phone screen, and the payload is short enough that
        // the extra redundancy costs only a few modules.
        errorCorrectionLevel: 'Q',
        // Below 4 modules of quiet zone many readers stop locking on.
        margin: 4,
      })
    : null;

  return (
    <Container className="max-w-lg py-10">
      <Link
        href="/organizer/tickets"
        className="mb-4 inline-block text-sm font-semibold text-muted no-underline hover:text-coral"
      >
        {t.ticketDetail.back}
      </Link>
      <Card className="space-y-4 p-6 text-center">
        <div>
          <h1 className="text-xl font-bold text-ink">{ticket.event.title}</h1>
          <p className="mt-1 text-sm text-muted">
            {ticket.ticketType.name} · {formatDateTime(ticket.event.startsAt, locale)}
          </p>
          <p className="text-sm text-muted">{eventLocationLine(ticket.event)}</p>
        </div>

        <div className="flex justify-center">
          <StatusBadge status={ticket.status} locale={locale} kind="generic" />
        </div>

        {!live || !qrSvg ? (
          <p className="text-sm text-muted">
            {t.ticketDetail.qrDisabled(ticketStateWord(ticket.status, locale))}
          </p>
        ) : (
          <>
            {/* The screen is the ticket: keep it awake while the QR shows. */}
            <TicketScreenAwake />
            <div
              className="mx-auto w-64 max-w-full rounded bg-white p-2 [&_svg]:h-auto [&_svg]:w-full"
              // QR SVG is generated server-side by the qrcode library from our
              // own token — no user-controlled markup.
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
            <p className="text-xs text-muted">{t.ticketDetail.brightness}</p>
            <p className="break-all text-xs text-muted">
              {t.ticketDetail.manualCode} {qrPayloadForToken(ticket.token)}
            </p>
            {ticket.status === 'CHECKED_IN' && ticket.checkedInAt && (
              <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">
                {t.ticketDetail.checkedInAt(formatDateTime(ticket.checkedInAt, locale))}
              </p>
            )}
          </>
        )}
      </Card>
    </Container>
  );
}
