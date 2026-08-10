import Link from 'next/link';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { eventLocationLine } from '@/lib/event-display';
import { formatDateTime } from '@/lib/format';
import {
  groupTicketsByEvent,
  isTicketLive,
  myTicketsWhere,
  type TicketEventGroup,
} from '@/lib/tickets/my-tickets';
import { Card, Container, LinkButton } from '@/components/ui';
import { EventPosterThumb } from '@/components/organizer/EventPosterThumb';
import { TicketStatusBadge } from '@/components/tickets/TicketStatusBadge';
import { getLocale } from '@/i18n/getLocale';
import { getDictionary, type Locale } from '@/i18n/config';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'My tickets — DondeGO',
  robots: { index: false, follow: false },
};

type AccountTicket = Awaited<ReturnType<typeof loadTickets>>[number];

function loadTickets(user: { id: string; email: string }) {
  return prisma.ticket.findMany({
    where: myTicketsWhere(user),
    include: {
      event: {
        select: {
          id: true,
          title: true,
          startsAt: true,
          venue: true,
          address: true,
          city: true,
          coverImage: true,
        },
      },
      ticketType: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
}

function ChevronIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="shrink-0"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

function EventTicketGroup({
  group,
  locale,
  t,
  dimmed,
}: {
  group: TicketEventGroup<AccountTicket>;
  locale: Locale;
  t: ReturnType<typeof getDictionary>['tickets'];
  dimmed?: boolean;
}) {
  const { event, tickets } = group;

  return (
    <Card className={dimmed ? 'opacity-90' : undefined}>
      <div className="flex gap-4 border-b border-ink/5 p-4 sm:p-5">
        <Link href={`/events/${event.id}`} className="shrink-0 no-underline">
          <EventPosterThumb eventId={event.id} title={event.title} coverImage={event.coverImage} />
        </Link>
        <div className="min-w-0 flex-1">
          <Link
            href={`/events/${event.id}`}
            className="block font-semibold leading-snug text-ink no-underline hover:text-coral"
          >
            {event.title}
          </Link>
          <p className="mt-1 text-sm text-muted">{formatDateTime(event.startsAt, locale)}</p>
          <p className="truncate text-sm text-muted">{eventLocationLine(event)}</p>
          <p className="mt-1 text-sm font-semibold text-ink">
            {tickets.length} {tickets.length === 1 ? t.ticketSingular : t.ticketsCount}
          </p>
        </div>
      </div>

      {/* One row per ticket: each carries its own QR, so each is its own link. */}
      <ul className="divide-y divide-ink/5">
        {tickets.map((ticket, index) => (
          <li key={ticket.id}>
            <Link
              href={`/account/tickets/${ticket.id}`}
              className="flex items-center gap-3 px-4 py-3 text-sm no-underline transition hover:bg-surface sm:px-5"
            >
              <span className="min-w-0 flex-1 truncate text-ink">
                <span className="font-medium">{ticket.ticketType.name}</span>
                {tickets.length > 1 && (
                  <span className="text-muted">
                    {' '}
                    · {t.ticketLabel} {index + 1}
                  </span>
                )}
              </span>
              <TicketStatusBadge status={ticket.status} locale={locale} />
              {/* A refunded or cancelled ticket has no scannable code, so it
                  does not get a call to action promising one. */}
              {isTicketLive(ticket.status) && (
                <span className="hidden font-semibold text-coral sm:inline">{t.showQr}</span>
              )}
              <ChevronIcon />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default async function AccountTicketsPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?redirect=/account/tickets');

  const locale = getLocale();
  const t = getDictionary(locale).tickets;

  const tickets = await loadTickets(user);
  const { upcoming, past } = groupTicketsByEvent(tickets);

  return (
    <Container className="max-w-3xl py-10">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-ink">{t.title}</h1>
        {tickets.length > 0 && (
          <p className="mt-1 text-sm text-muted">
            {tickets.length} {tickets.length === 1 ? t.ticketSingular : t.ticketsCount}
          </p>
        )}
      </div>

      {tickets.length === 0 ? (
        <Card className="space-y-4 p-12 text-center">
          <p className="font-semibold text-ink">{t.emptyTitle}</p>
          <p className="text-sm text-muted">{t.emptyText}</p>
          <LinkButton href="/events" variant="primary">
            {t.browseEvents}
          </LinkButton>
        </Card>
      ) : (
        <div className="space-y-10">
          {upcoming.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wide text-muted">{t.upcoming}</h2>
              {upcoming.map((group) => (
                <EventTicketGroup key={group.event.id} group={group} locale={locale} t={t} />
              ))}
            </section>
          )}

          {past.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wide text-muted">{t.past}</h2>
              {past.map((group) => (
                <EventTicketGroup key={group.event.id} group={group} locale={locale} t={t} dimmed />
              ))}
            </section>
          )}
        </div>
      )}
    </Container>
  );
}
