import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import type { EventStatus, Prisma } from '@prisma/client';
import { formatDateTime } from '@/lib/format';
import { Card } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { EventPosterThumb } from '@/components/organizer/EventPosterThumb';
import { getDictionary, type Dictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

function filters(
  t: Dictionary['admin']['events']
): Array<{ key: string; label: string; statuses?: EventStatus[] }> {
  return [
    { key: 'created', label: t.filterCreated, statuses: ['DRAFT'] },
    { key: 'review', label: t.filterReview, statuses: ['SUBMITTED', 'IN_REVIEW', 'APPROVED'] },
    { key: 'published', label: t.filterPublished, statuses: ['PUBLISHED'] },
    { key: 'rejected', label: t.filterRejected, statuses: ['REJECTED'] },
    { key: 'archived', label: t.filterArchived, statuses: ['ARCHIVED', 'CANCELLED', 'COMPLETED'] },
    { key: 'all', label: t.filterAll },
  ];
}

export default async function AdminEventsPage({
  searchParams,
}: {
  searchParams: { filter?: string; status?: string };
}) {
  const locale = getLocale();
  const t = getDictionary(locale).admin.events;
  const buckets = filters(t);
  const active =
    buckets.find((filter) => filter.key === (searchParams.filter ?? '')) ??
    (searchParams.status
      ? {
          key: 'status',
          label: searchParams.status,
          statuses: [searchParams.status as EventStatus],
        }
      : buckets[0]);

  const where: Prisma.EventWhereInput = active.statuses ? { status: { in: active.statuses } } : {};

  const events = await prisma.event.findMany({
    where,
    include: { organizer: { select: { name: true, email: true } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-ink">{t.title}</h1>

      <div className="flex flex-wrap gap-2">
        {buckets.map((filter) => (
          <Link
            key={filter.key}
            href={`/admin/events?filter=${filter.key}`}
            className={
              filter.key === active.key
                ? 'rounded bg-coral px-3 py-1.5 text-sm font-semibold text-white no-underline'
                : 'rounded border border-black/10 px-3 py-1.5 text-sm font-semibold text-body no-underline hover:border-coral dark:border-white/15'
            }
          >
            {filter.label}
          </Link>
        ))}
      </div>

      {events.length === 0 ? (
        <Card className="p-8 text-center text-muted">{t.empty}</Card>
      ) : (
        <div className="space-y-2">
          {events.map((event) => (
            <Card key={event.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <Link href={`/admin/events/${event.id}`} className="shrink-0 no-underline">
                <EventPosterThumb eventId={event.id} title={event.title} coverImage={event.coverImage} />
              </Link>
              <div className="min-w-0 flex-1">
                <Link
                  href={`/admin/events/${event.id}`}
                  className="block truncate font-semibold text-ink no-underline hover:text-coral"
                >
                  {event.title}
                </Link>
                <p className="text-sm text-muted">
                  {formatDateTime(event.startsAt, locale)} · {event.venue} · {t.byOrganizer}{' '}
                  {event.organizer.name} ({event.organizer.email}) ·{' '}
                  {event.isFree ? t.free : t.paid}
                </p>
              </div>
              <StatusBadge status={event.status} locale={locale} />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
