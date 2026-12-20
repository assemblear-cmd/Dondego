import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { formatDateTimeShort } from '@/lib/format';
import { Card, LinkButton } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { EventPosterThumb } from '@/components/organizer/EventPosterThumb';
import { ConsoleTopBar } from '@/components/organizer/ConsoleTopBar';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

export default async function OrganizerEventsPage() {
  const user = (await getCurrentUser())!;
  const locale = await getLocale();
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
    <div className="space-y-4">
      <ConsoleTopBar title={t.events.title} />

      {/* The app puts one full-width button above the list; on a wider screen
          it shrinks back to its own width. */}
      <LinkButton href="/organizer/events/new" variant="primary" className="w-full sm:w-auto">
        {t.events.createEvent}
      </LinkButton>

      <div className="space-y-2">
        {events.map((event) => {
          const sold = event.ticketTypes.reduce((sum, tt) => sum + tt.sold, 0);
          const capacity = event.ticketTypes.reduce((sum, tt) => sum + tt.quantity, 0);
          return (
            <Link
              key={event.id}
              href={`/organizer/events/${event.id}`}
              className="block no-underline"
            >
              {/* The app's row: square poster, title, date, status chip, with
                  the sold line under it. The full address lived here once and
                  cost four lines a row on a phone; it belongs on the event. */}
              <Card className="p-3 transition hover:border-coral/40">
                <div className="flex items-center gap-3">
                  <EventPosterThumb
                    eventId={event.id}
                    title={event.title}
                    coverImage={event.coverImage}
                    shape="square"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-ink">{event.title}</span>
                    <p className="mt-0.5 truncate text-sm text-muted">
                      {formatDateTimeShort(event.startsAt, locale)}
                    </p>
                  </div>
                  <StatusBadge status={event.status} locale={locale} />
                </div>
                <p className="mt-2 text-xs text-muted">
                  {t.events.soldLine(sold, capacity, event._count.tickets)}
                </p>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
