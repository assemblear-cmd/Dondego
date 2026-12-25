import type { Metadata } from 'next';
import { Container } from '@/components/ui';
import { SearchBar } from '@/components/events/SearchBar';
import { EventCategoryStrip } from '@/components/events/EventCategoryStrip';
import { SearchResults } from '@/components/events/SearchResults';
import {
  countListedShowCategories,
  listedShowInCategory,
  rankCategoryCounts,
} from '@/lib/data/categoryCounts';
import { searchListedShows } from '@/lib/data/shows';
import { localizedEventCategories, toEventCategory } from '@/lib/event-categories';
import { getDictionary, type Locale } from '@/i18n/config';
import { listingIndexing } from '@/lib/seo';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { fill } from '@/i18n/fill';

// `searchParams` makes this page dynamic whatever else it does, so the filters
// are read per request. The locale still comes from the path rather than a
// cookie, which is what keeps the shared header out of the dynamic path.
export const dynamic = 'force-dynamic';

export async function generateMetadata(props: EventsPageProps): Promise<Metadata> {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { query, city, date, period } = searchParams;
  return {
    title: getDictionary(params.locale).events.metaTitle,
    // The catalogue is a page; a search of it is a view, and so is one category
    // of it — see `listingIndexing`. The category is read the way the page
    // reads it, so a slug that filters nothing leaves this the catalogue.
    ...listingIndexing('/events', params.locale, {
      filtered: Boolean(query || city || date || period || toEventCategory(searchParams.category)),
    }),
  };
}

interface EventsPageProps {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{
    query?: string;
    city?: string;
    category?: string;
    date?: string;
    period?: string;
  }>;
}

/** The current search with one filter swapped — how the category strip links. */
function searchHref(
  searchParams: Awaited<EventsPageProps['searchParams']>,
  category?: string
): string {
  const params = new URLSearchParams();
  const { query, city, date, period } = searchParams;
  if (query) params.set('query', query);
  if (city) params.set('city', city);
  if (date) params.set('date', date);
  if (period) params.set('period', period);
  if (category) params.set('category', category);
  const search = params.toString();
  return search ? `/events?${search}` : '/events';
}

export default async function EventsPage(props: EventsPageProps) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { query, city, date, period } = searchParams;
  const locale = params.locale;
  const t = getDictionary(locale).events;
  const category = toEventCategory(searchParams.category);

  // Searched once, without the category filter: the same result set both
  // decides the strip's counts and — filtered here — what is listed, so a chip
  // can never advertise a number this page would not show.
  const matches = await searchListedShows({ query, city, date, period });
  const shows = category
    ? matches.filter((show) => listedShowInCategory(show, category))
    : matches;
  const counts = countListedShowCategories(matches);

  // A human-readable summary of what is being filtered on.
  const filters: string[] = [];
  if (query) filters.push(`"${query}"`);
  if (city) filters.push(fill(t.inCity, { city }));
  if (category) filters.push(eventCategoryLabel(locale, category));
  if (period === 'weekend') filters.push(t.thisWeekend);
  if (date) filters.push(fill(t.fromDate, { date }));

  return (
    <main className="min-h-screen bg-surface">
      <div className="border-b border-ink/5 bg-card py-4">
        <Container>
          <SearchBar
            defaultValues={searchParams}
            copy={getDictionary(locale).search}
            categories={localizedEventCategories(locale)}
          />
        </Container>
      </div>

      <Container className="pt-8">
        <div className="mb-4">
          <h1 className="text-2xl font-bold text-ink">
            {shows.length} {shows.length === 1 ? t.eventSingular : t.eventsCount}
          </h1>
          {filters.length > 0 && (
            <p className="mt-1 text-sm text-muted">
              {t.filteredBy}: {filters.join(' · ')}
            </p>
          )}
        </div>
      </Container>

      {/* The site-wide category bar, over the categories these results actually
          hold — the same strip the weekend and day pages carry. */}
      <EventCategoryStrip
        locale={locale}
        ariaLabel={t.categoriesAria}
        activeKey={category ?? 'all'}
        items={[
          { key: 'all', label: t.allCategories, href: searchHref(searchParams) },
          ...rankCategoryCounts(counts, category).map(({ category: slug, count }) => ({
            key: slug,
            label: eventCategoryLabel(locale, slug),
            href: searchHref(searchParams, slug),
            count,
          })),
        ]}
      />

      <Container className="py-8">
        <SearchResults
          shows={shows}
          locale={locale}
          copy={{
            emptyTitle: t.emptyTitle,
            emptyText: t.emptyText,
            free: t.free,
            tba: t.tba,
          }}
        />
      </Container>
    </main>
  );
}
