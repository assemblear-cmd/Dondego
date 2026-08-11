import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { eventLocationLine } from '@/lib/event-display';
import { formatDateTime } from '@/lib/format';
import { Card, LinkButton } from '@/components/ui';
import { getDictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { getLocale } from '@/i18n/getLocale';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { EventPosterThumb } from '@/components/organizer/EventPosterThumb';

export const dynamic = 'force-dynamic';

export default async function OrganizerEventsPage() {
  const user = (await getCurrentUser())!;
  const locale = getLocale();
  const t = getDictionary(locale).organizer.events;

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
        <p className="text-lg text-muted">{t.empty}</p>
        <LinkButton href="/organizer/events/new" variant="primary">
          {t.create}
        </LinkButton>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-ink">{t.title}</h1>
        <LinkButton href="/organizer/events/new" variant="primary" size="sm">
          {t.create}
        </LinkButton>
      </div>

      <div className="space-y-3">
        {events.map((event) => {
          const sold = event.ticketTypes.reduce((sum, tt) => sum + tt.sold, 0);
          const capacity = event.ticketTypes.reduce((sum, tt) => sum + tt.quantity, 0);
          return (
            <Card key={event.id} className="p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                <Link href={`/organizer/events/${event.id}`} className="shrink-0 no-underline">
                  <EventPosterThumb eventId={event.id} title={event.title} coverImage={event.coverImage} />
                </Link>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/organizer/events/${event.id}`}
                    className="block truncate font-semibold text-ink no-underline hover:text-coral"
                  >
                    {event.title}
                  </Link>
                  <p className="mt-0.5 text-sm text-muted">
                    {formatDateTime(event.startsAt, locale)} · {eventLocationLine(event)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-4 text-sm">
                  <span className="text-muted">
                    {fill(t.sold, { sold, capacity })} ·{' '}
                    {fill(t.checkedIn, { count: event._count.tickets })}
                  </span>
                  <StatusBadge status={event.status} locale={locale} />
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
