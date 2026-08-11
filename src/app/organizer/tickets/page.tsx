import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { eventLocationLine } from '@/lib/event-display';
import { formatDateTime } from '@/lib/format';
import { Card, LinkButton } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

export default async function MyTicketsPage() {
  // The layout already sent logged-out visitors to /login.
  const user = (await getCurrentUser())!;
  const locale = getLocale();
  const t = getOrganizerCopy(locale);

  // Tickets bought while logged in (ownerUserId) plus guest purchases made
  // with the same email before registering.
  const tickets = await prisma.ticket.findMany({
    where: {
      OR: [{ ownerUserId: user.id }, { order: { buyerEmail: user.email } }],
    },
    include: {
      event: {
        select: { id: true, title: true, startsAt: true, venue: true, address: true, city: true },
      },
      ticketType: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  // Same shape as the empty events tab: one sentence, one button.
  if (tickets.length === 0) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-6 text-center">
        <p className="text-lg text-muted">{t.myTickets.empty}</p>
        <LinkButton href="/events" variant="primary">
          {t.myTickets.browseEvents}
        </LinkButton>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-ink">{t.myTickets.title}</h1>

      <div className="space-y-3">
        {tickets.map((ticket) => (
          <Link
            key={ticket.id}
            href={`/account/tickets/${ticket.id}`}
            className="block no-underline"
          >
            <Card className="flex items-center justify-between gap-3 p-4 transition hover:border-coral">
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">{ticket.event.title}</p>
                <p className="text-sm text-muted">
                  {ticket.ticketType.name} · {formatDateTime(ticket.event.startsAt, locale)} ·{' '}
                  {eventLocationLine(ticket.event)}
                </p>
              </div>
              <StatusBadge status={ticket.status} locale={locale} kind="generic" />
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
