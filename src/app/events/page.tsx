import type { Metadata } from 'next';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { Container } from '@/components/ui';
import { SearchBar } from '@/components/events/SearchBar';
import { CategoryFilter } from '@/components/events/CategoryFilter';
import { EventGrid } from '@/components/events/EventGrid';
import { categoryLabel, localizedCategories } from '@/lib/categories';
import { weekendDateRange } from '@/lib/weekend';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';
import { fill } from '@/i18n/fill';

export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  return { title: getDictionary(getLocale()).events.metaTitle };
}

interface EventsPageProps {
  searchParams: {
    query?: string;
    city?: string;
    category?: string;
    date?: string;
    period?: string;
  };
}

export default async function EventsPage({ searchParams }: EventsPageProps) {
  const { query, city, category, date, period } = searchParams;

  const now = new Date();

  // Build the startsAt gte boundary
  let startsAtGte = now;
  let startsAtLt: Date | undefined;
  if (period === 'weekend') {
    const weekend = weekendDateRange();
    startsAtGte = weekend.start > now ? weekend.start : now;
    startsAtLt = weekend.endExclusive;
  }
  if (date) {
    const parsed = new Date(date);
    if (!isNaN(parsed.getTime()) && parsed > now) {
      startsAtGte = parsed;
      startsAtLt = undefined;
    }
  }

  const where: Prisma.EventWhereInput = {
    isPublished: true,
    status: 'PUBLISHED',
    startsAt: { gte: startsAtGte, ...(startsAtLt ? { lt: startsAtLt } : {}) },
    ...(category ? { category } : {}),
    // `contains` is case-SENSITIVE on PostgreSQL: without `mode`, searching
    // "teatro" matches nothing titled "Teatro ...". Same fix as /api/events.
    city: { contains: city ?? 'Santiago', mode: 'insensitive' },
    ...(query
      ? {
          OR: [
            { title: { contains: query, mode: 'insensitive' } },
            { description: { contains: query, mode: 'insensitive' } },
            { venue: { contains: query, mode: 'insensitive' } },
            { city: { contains: query, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  // Bounded so one page render cannot pull the whole catalogue (with every
  // ticket type) into memory and emit a card — and a remote image — for each.
  const events = await prisma.event.findMany({
    where,
    include: { ticketTypes: true },
    orderBy: { startsAt: 'asc' },
    take: 200,
  });

  const locale = getLocale();
  const t = getDictionary(locale).events;

  // Build a human-readable active filter summary
  const filters: string[] = [];
  if (query) filters.push(`"${query}"`);
  if (city) filters.push(fill(t.inCity, { city }));
  if (category) filters.push(categoryLabel(category, locale));
  if (period === 'weekend') filters.push(t.thisWeekend);
  if (date) filters.push(fill(t.fromDate, { date }));

  return (
    <main className="min-h-screen bg-surface">
      {/* Search bar strip */}
      <div className="bg-card border-b border-ink/5 py-4">
        <Container>
          <SearchBar
            defaultValues={searchParams}
            copy={getDictionary(locale).search}
            categories={localizedCategories(locale)}
          />
        </Container>
      </div>

      <Container className="py-8">
        {/* Heading + filter summary */}
        <div className="mb-4">
          <h1 className="text-2xl font-bold text-ink">
            {events.length} {events.length === 1 ? t.eventSingular : t.eventsCount}
          </h1>
          {filters.length > 0 && (
            <p className="text-muted text-sm mt-1">
              {t.filteredBy}: {filters.join(' · ')}
            </p>
          )}
        </div>

        {/* Category chips */}
        <div className="mb-6">
          <CategoryFilter active={category} />
        </div>

        {/* Results */}
        <EventGrid events={events} />
      </Container>
    </main>
  );
}
