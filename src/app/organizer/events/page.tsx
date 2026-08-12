import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { eventPlaceLabel } from '@/lib/event-display';
import { formatDateTime } from '@/lib/format';
import { Card, LinkButton } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { EventPosterThumb } from '@/components/organizer/EventPosterThumb';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

export default async function OrganizerEventsPage() {
  const user = (await getCurrentUser())!;
  const locale = getLocale();
  const t = getOrganizerCopy(locale);

  const events = await prisma.event.findMany({
    where: { organizerId: user.id },
    include: {
      ticketTypes: { select: { quantity: true, sold: true } },
      _count: { select: { tickets: { where: { status: 'CHECKED_IN' } } } },
    },
    orderBy: { createdAt: 'desc' },
  });

  // Nothing to manage yet, so the tab is one sentence and one button — no
  // heading, no empty table, nothing else to read past.
  if (events.length === 0) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-6 text-center">
        <p className="text-lg text-muted">{t.events.empty}</p>
        <LinkButton href="/organizer/events/new" variant="primary">
          {t.events.createEvent}
        </LinkButton>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-ink">{t.events.title}</h1>
        <LinkButton href="/organizer/events/new" variant="primary" size="sm">
          {t.events.createEvent}
        </LinkButton>
      </div>

      <div className="space-y-3">
        {events.map((event) => {
          const sold = event.ticketTypes.reduce((sum, tt) => sum + tt.sold, 0);
          const capacity = event.ticketTypes.reduce((sum, tt) => sum + tt.quantity, 0);
          return (
            <Link
              key={event.id}
              href={`/organizer/events/${event.id}`}
              className="block no-underline"
            >
              <Card className="p-4 transition hover:border-coral/40 sm:p-5">
                {/* The app's row: poster on the left, title, one line of
                    "when · where", and the numbers. Stacking the poster above the
                    text and spelling out the full address cost four lines a row
                    on a phone — the address belongs on the event page. */}
                <div className="flex items-start gap-3 sm:items-center sm:gap-4">
                  <span className="shrink-0">
                    <EventPosterThumb
                      eventId={event.id}
                      title={event.title}
                      coverImage={event.coverImage}
                      className="w-16 sm:w-24"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">
                      {event.title}
                    </span>
                    <p className="mt-0.5 truncate text-sm text-muted">
                      {formatDateTime(event.startsAt, locale)} · {eventPlaceLabel(event)}
                    </p>
                    <p className="mt-0.5 truncate text-sm text-muted sm:hidden">
                      {t.events.soldLine(sold, capacity, event._count.tickets)}
                    </p>
                    <p className="mt-2 sm:hidden">
                      <StatusBadge status={event.status} locale={locale} />
                    </p>
                  </div>
                  <div className="hidden shrink-0 items-center gap-4 text-sm sm:flex">
                    <span className="text-muted">
                      {t.events.soldLine(sold, capacity, event._count.tickets)}
                    </span>
                    <StatusBadge status={event.status} locale={locale} />
                  </div>
                </div>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
