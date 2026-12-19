import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { claimIdentity, isAdmin } from '@/lib/authz';
import { eventLocationLine } from '@/lib/event-display';
import { qrPayloadForToken } from '@/lib/tickets/tokens';
import { isTicketLive, ownsTicket } from '@/lib/tickets/my-tickets';
import { formatDateTime } from '@/lib/format';
import { Card, Container } from '@/components/ui';
import { TicketStatusBadge } from '@/components/tickets/TicketStatusBadge';
import { TicketScreenAwake } from '@/components/tickets/TicketScreenAwake';
import { getLocale } from '@/i18n/getLocale';
import { getDictionary } from '@/i18n/config';

export const dynamic = 'force-dynamic';

// The QR encodes only the random ticket token (no personal data); staff scan
// it in the in-app scanner, which verifies against the DB server-side. Every
// live ticket has one, free events included — the paid scanner add-on decides
// whether the door can scan it, not whether the ticket exists.
export default async function TicketDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?redirect=/account/tickets/${params.id}`);

  const locale = await getLocale();
  const t = getDictionary(locale).tickets;

  const ticket = await prisma.ticket.findUnique({
    where: { id: params.id },
    include: {
      event: {
        select: {
          id: true,
          title: true,
          startsAt: true,
          venue: true,
          address: true,
          city: true,
        },
      },
      ticketType: { select: { name: true } },
      order: { select: { id: true, buyerEmail: true, userId: true } },
    },
  });
  if (!ticket) notFound();

  // An admin can open any ticket to settle a dispute at the door; everyone
  // else only ever sees their own. A guest purchase is claimed by address, so
  // the claim waits on that address being verified.
  const viewer = await claimIdentity(user);
  if (!ownsTicket(ticket, viewer) && !isAdmin(user)) notFound();

  const live = isTicketLive(ticket.status);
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
        ← {t.back}
      </Link>

      <Card className="space-y-4 p-6 text-center">
        <div>
          <Link
            href={`/events/${ticket.event.id}`}
            className="text-xl font-bold text-ink no-underline hover:text-coral"
          >
            <h1>{ticket.event.title}</h1>
          </Link>
          <p className="mt-1 text-sm text-muted">
            {ticket.ticketType.name} · {formatDateTime(ticket.event.startsAt, locale)}
          </p>
          <p className="text-sm text-muted">{eventLocationLine(ticket.event)}</p>
        </div>

        <div className="flex justify-center">
          <TicketStatusBadge status={ticket.status} locale={locale} />
        </div>

        {!live || !qrSvg ? (
          <p className="text-sm text-muted">{t.qrDisabled}</p>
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
            <p className="text-xs text-muted">{t.brightness}</p>
            {ticket.status === 'CHECKED_IN' && ticket.checkedInAt && (
              <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">
                {t.checkedInAt} {formatDateTime(ticket.checkedInAt, locale)}
              </p>
            )}
          </>
        )}

        <div className="border-t border-ink/5 pt-4 text-xs text-muted">
          {ticket.attendeeName && (
            <p>
              {t.attendee}: {ticket.attendeeName}
            </p>
          )}
          <p className="break-all">
            {t.orderRef}: {ticket.order.id}
          </p>
        </div>
      </Card>
    </Container>
  );
}
