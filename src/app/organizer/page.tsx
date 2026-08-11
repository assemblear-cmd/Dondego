import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { Card, LinkButton } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { EventPosterThumb } from '@/components/organizer/EventPosterThumb';
import { LanguageMenu } from '@/components/layout/LanguageMenu';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

export default async function OrganizerDashboardPage() {
  const user = (await getCurrentUser())!;
  const locale = getLocale();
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
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-ink">{t.dashboard.title}</h1>
        <LanguageMenu
          current={locale}
          label={t.dashboard.settings}
          buttonClassName="flex items-center gap-2 rounded border border-black/15 px-3 py-2 text-sm font-semibold text-ink hover:border-coral hover:text-coral dark:border-white/20"
        />
      </div>

      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
        <LinkButton href="/organizer/events" variant="primary" size="sm" className="w-full sm:w-auto">
          {t.dashboard.yourEvents}
        </LinkButton>
        <div className="grid grid-cols-2 gap-2 sm:contents">
          <LinkButton href="/organizer/scanner" variant="secondary" size="sm">
            {t.dashboard.openScanner}
          </LinkButton>
          <LinkButton href="/organizer/payouts" variant="secondary" size="sm">
            {t.dashboard.finance}
          </LinkButton>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:max-w-xl">
        {stats.map((stat) => (
          <Card key={stat.label} className="p-4">
            <p className="text-lg font-bold text-ink">{stat.value}</p>
            <p className="text-xs text-muted">{stat.label}</p>
          </Card>
        ))}
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-ink">{t.dashboard.yourEvents}</h2>
          <Link href="/organizer/events" className="text-sm font-semibold text-coral no-underline hover:underline">
            {t.dashboard.allEvents}
          </Link>
        </div>
        {events.length === 0 ? (
          <Card className="p-8 text-center text-muted">{t.dashboard.noEvents}</Card>
        ) : (
          <div className="space-y-2">
            {events.map((event) => (
              <Card key={event.id} className="flex items-center gap-4 p-4">
                <Link
                  href={`/organizer/events/${event.id}`}
                  className="flex min-w-0 flex-1 items-center gap-3 no-underline"
                >
                  <EventPosterThumb
                    eventId={event.id}
                    title={event.title}
                    coverImage={event.coverImage}
                    className="w-16 sm:w-20"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink hover:text-coral">
                      {event.title}
                    </span>
                    <span className="mt-0.5 block text-sm text-muted">
                      {formatDateTime(event.startsAt, locale)}
                    </span>
                  </span>
                </Link>
                <StatusBadge status={event.status} locale={locale} />
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
