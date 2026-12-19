import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { formatDateTimeShort } from '@/lib/format';
import { Card } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { EventPosterThumb } from '@/components/organizer/EventPosterThumb';
import { ConsoleTopBar } from '@/components/organizer/ConsoleTopBar';
import { OrganizerSettingsMenu } from '@/components/organizer/OrganizerSettingsMenu';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

export default async function OrganizerDashboardPage() {
  const user = (await getCurrentUser())!;
  const locale = await getLocale();
  const t = getOrganizerCopy(locale);

  const [events, soldTickets, checkedIn] = await Promise.all([
    prisma.event.findMany({
      where: { organizerId: user.id },
      select: { id: true, title: true, status: true, startsAt: true, coverImage: true },
      orderBy: { createdAt: 'desc' },
      take: 6,
    }),
    prisma.ticket.count({
      where: { event: { organizerId: user.id }, status: { in: ['ISSUED', 'CHECKED_IN'] } },
    }),
    prisma.ticket.count({ where: { event: { organizerId: user.id }, status: 'CHECKED_IN' } }),
  ]);

  const stats: Array<{ label: string; value: string }> = [
    { label: t.dashboard.ticketsSold, value: String(soldTickets) },
    { label: t.dashboard.checkedIn, value: String(checkedIn) },
  ];

  return (
    <div className="space-y-6">
      <ConsoleTopBar
        title={t.dashboard.title}
        actions={
          <OrganizerSettingsMenu
            current={locale}
            labels={{
              settings: t.dashboard.settings,
              language: t.dashboard.settingsLanguage,
              theme: t.dashboard.settingsTheme,
            }}
            themeCopy={getDictionary(locale).theme}
          />
        }
      />

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-ink">{t.dashboard.yourEvents}</h2>
          <Link
            href="/organizer/events"
            className="text-sm font-semibold text-coral no-underline hover:underline"
          >
            {t.dashboard.allEvents}
          </Link>
        </div>
        {events.length === 0 ? (
          <Card className="p-8 text-center text-muted">{t.dashboard.noEvents}</Card>
        ) : (
          <div className="space-y-2">
            {events.map((event) => (
              <Link
                key={event.id}
                href={`/organizer/events/${event.id}`}
                className="block no-underline"
              >
                {/* The app's row: square poster, title, date, status chip. */}
                <Card className="flex items-center gap-3 p-3 transition hover:border-coral/40">
                  <EventPosterThumb
                    eventId={event.id}
                    title={event.title}
                    coverImage={event.coverImage}
                    shape="square"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-ink">{event.title}</span>
                    <span className="mt-0.5 block truncate text-sm text-muted">
                      {formatDateTimeShort(event.startsAt, locale)}
                    </span>
                  </span>
                  <StatusBadge status={event.status} locale={locale} />
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>

      {events[0] && (
        <Link
          href={`/organizer/scanner?eventId=${encodeURIComponent(events[0].id)}`}
          className="flex w-full items-center justify-center rounded-md border border-ink/20 bg-card px-4 py-2.5 text-sm font-semibold text-ink no-underline transition hover:border-coral hover:text-coral"
        >
          {t.dashboard.openScanner}
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 sm:max-w-xl">
        {stats.map((stat) => (
          <Card key={stat.label} className="p-4">
            <p className="text-2xl font-extrabold text-ink">{stat.value}</p>
            <p className="text-xs text-muted">{stat.label}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
