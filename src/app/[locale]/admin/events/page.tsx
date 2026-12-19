import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import type { EventStatus, Prisma } from '@prisma/client';
import { formatDateTime } from '@/lib/format';
import { Card, scrollStrip, scrollStripItem } from '@/components/ui';
import { eventPlaceLabel } from '@/lib/event-display';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { EventPosterThumb } from '@/components/organizer/EventPosterThumb';
import { requireAdminPage } from '@/lib/admin/guard';

export const dynamic = 'force-dynamic';

const FILTERS: Array<{ key: string; label: string; statuses?: EventStatus[] }> = [
  { key: 'created', label: 'Created', statuses: ['DRAFT'] },
  { key: 'review', label: 'In review', statuses: ['SUBMITTED', 'IN_REVIEW', 'APPROVED'] },
  { key: 'published', label: 'Published', statuses: ['PUBLISHED'] },
  { key: 'rejected', label: 'Rejected', statuses: ['REJECTED'] },
  { key: 'archived', label: 'Archived', statuses: ['ARCHIVED', 'CANCELLED', 'COMPLETED'] },
  { key: 'all', label: 'All' },
];

export default async function AdminEventsPage(props: {
  searchParams: Promise<{ filter?: string; status?: string }>;
}) {
  await requireAdminPage();

  const searchParams = await props.searchParams;
  const active =
    FILTERS.find((filter) => filter.key === (searchParams.filter ?? '')) ??
    (searchParams.status ? { key: 'status', label: searchParams.status, statuses: [searchParams.status as EventStatus] } : FILTERS[0]);

  const where: Prisma.EventWhereInput = active.statuses ? { status: { in: active.statuses } } : {};

  const events = await prisma.event.findMany({
    where,
    include: { organizer: { select: { name: true, email: true } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-ink">Event moderation</h1>

      {/* The bucket chips ride the same single scrollable line the app puts
          its category chips on, instead of wrapping into a block of rows. */}
      <div className={scrollStrip}>
        {FILTERS.map((filter) => (
          <Link
            key={filter.key}
            href={`/admin/events?filter=${filter.key}`}
            aria-current={filter.key === active.key ? 'page' : undefined}
            className={`${scrollStripItem} rounded px-3 py-2 text-sm font-semibold no-underline sm:py-1.5 ${
              filter.key === active.key
                ? 'bg-coral text-white'
                : 'border border-black/10 text-body hover:border-coral dark:border-white/15'
            }`}
          >
            {filter.label}
          </Link>
        ))}
      </div>

      {events.length === 0 ? (
        <Card className="p-8 text-center text-muted">No events in this bucket.</Card>
      ) : (
        <div className="space-y-2 sm:space-y-3">
          {events.map((event) => (
            <Card key={event.id} className="p-4 sm:p-5">
              {/* Poster, title, one line of "when · where": the row the app
                  draws and the organizer console draws. Who submitted it is
                  admin-only detail, so it sits on a line of its own rather than
                  pushing the row into a wrap. The status chip drops below the
                  text on a phone — held on the right it left the title and the
                  date with about half a line each. */}
              <Link
                href={`/admin/events/${event.id}`}
                className="flex items-start gap-3 no-underline sm:items-center sm:gap-4"
              >
                <EventPosterThumb
                  eventId={event.id}
                  title={event.title}
                  coverImage={event.coverImage}
                  className="w-16 sm:w-24"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink hover:text-coral">
                    {event.title}
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-muted">
                    {formatDateTime(event.startsAt)} · {eventPlaceLabel(event)}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted">
                    {event.organizer.name} · {event.organizer.email} ·{' '}
                    {event.isFree ? 'free' : 'paid'}
                  </span>
                  <span className="mt-2 block sm:hidden">
                    <StatusBadge status={event.status} />
                  </span>
                </span>
                <span className="hidden shrink-0 sm:block">
                  <StatusBadge status={event.status} />
                </span>
              </Link>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
