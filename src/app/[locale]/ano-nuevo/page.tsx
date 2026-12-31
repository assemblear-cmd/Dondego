import Link from 'next/link';
import type { Metadata } from 'next';
import { Container } from '@/components/ui';
import { EventCategoryStrip } from '@/components/events/EventCategoryStrip';
import { JsonLd } from '@/components/seo/JsonLd';
import { ShowTileGrid } from '@/components/shows/ShowTileGrid';
import { getDictionary, type Locale } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { listedShowHref } from '@/lib/event-href';
import { HOME_CRUMB } from '@/lib/landing-copy';
import { newYearMosaic, newYearNight, NEW_YEAR_ART, NEW_YEAR_PATH } from '@/lib/new-year';
import { absoluteUrl, listingIndexing } from '@/lib/seo';
import { breadcrumbJsonLd, itemListJsonLd } from '@/lib/structured-data';
import {
  countListedShowCategories,
  listedShowInCategory,
  rankCategoryCounts,
} from '@/lib/data/categoryCounts';
import { getNewYearShows, isEventCategory } from '@/lib/data/shows';

// New Year's Eve on one page: the 31st from the first dinners, and the small
// hours of the 1st. The homepage poster opens it (see NewYearPoster).
//
// `searchParams` makes this page dynamic, as on /fin-de-semana; the listing
// behind it is cached for the hour.
export const dynamic = 'force-dynamic';

/** How many listings the ItemList names; the page itself shows all of them. */
const ITEM_LIST_LIMIT = 30;

type NewYearPageProps = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ category?: string }>;
};

export async function generateMetadata(props: NewYearPageProps): Promise<Metadata> {
  const [{ locale }, { category }] = await Promise.all([props.params, props.searchParams]);
  const t = getDictionary(locale).newYear;
  const night = newYearNight(new Date());
  const shows = await getNewYearShows(night.eveKey);
  const title = fill(t.metaTitle, { year: night.year });
  const description = fill(t.metaDescription, { year: night.year, count: shows.length });

  return {
    title,
    ...(shows.length > 0
      ? {
          description,
          openGraph: { title, description, images: [`${NEW_YEAR_ART}/costanera.webp`] },
        }
      : {}),
    // One category of the night is a view of it, and an empty night is not a
    // page yet: neither asks to be indexed.
    ...listingIndexing(NEW_YEAR_PATH, locale, {
      filtered: isEventCategory(category) || shows.length === 0,
    }),
  };
}

export default async function NewYearPage(props: NewYearPageProps) {
  const [{ locale }, { category }] = await Promise.all([props.params, props.searchParams]);
  const t = getDictionary(locale).newYear;
  const night = newYearNight(new Date());
  const allShows = await getNewYearShows(night.eveKey);
  const activeCategory = isEventCategory(category) ? category : undefined;
  // The same rule the chips are counted with, so a category never advertises
  // a number bigger than the page behind it.
  const shows = activeCategory
    ? allShows.filter((show) => listedShowInCategory(show, activeCategory))
    : allShows;
  const counts = countListedShowCategories(allShows);
  const heading = fill(t.heading, { year: night.year });

  return (
    <main className="min-h-screen bg-surface">
      {!activeCategory && allShows.length > 0 && (
        <>
          <JsonLd
            data={itemListJsonLd(
              heading,
              allShows.slice(0, ITEM_LIST_LIMIT).map((show) => ({
                name: show.title,
                url: absoluteUrl(listedShowHref(show)),
              }))
            )}
          />
          <JsonLd data={breadcrumbJsonLd([HOME_CRUMB, { name: heading, path: NEW_YEAR_PATH }])} />
        </>
      )}

      <div className="relative overflow-hidden bg-[#0b0828]">
        <div
          aria-hidden
          className="absolute inset-0 hidden bg-[url('/images/ano-nuevo/costanera.webp')] bg-cover bg-[72%_6%] sm:block"
        />
        <div
          aria-hidden
          className="absolute inset-0 bg-[url('/images/ano-nuevo/costanera-movil.webp')] bg-cover bg-[50%_55%] opacity-60 sm:hidden"
        />
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-r from-[#0b0828]/90 via-[#0b0828]/50 to-transparent"
        />
        <Container size="wide" className="relative py-8 sm:py-12">
          <p className="text-sm font-bold uppercase tracking-[0.14em] text-[#FFCE78]">{t.dates}</p>
          <h1 className="mt-2 max-w-2xl font-serif text-3xl font-bold leading-tight text-white sm:text-5xl">
            {heading}
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/85 sm:text-base">
            {t.intro}
          </p>
          <p className="mt-4 text-sm font-semibold text-white">
            {shows.length} {shows.length === 1 ? t.eventSingular : t.eventsCount}
          </p>
        </Container>
      </div>

      {allShows.length > 0 && (
        <EventCategoryStrip
          locale={locale}
          containerSize="wide"
          ariaLabel={t.categoriesAria}
          activeKey={activeCategory ?? 'all'}
          items={[
            { key: 'all', label: t.allCategories, href: NEW_YEAR_PATH },
            ...rankCategoryCounts(counts, activeCategory).map(({ category: slug, count }) => ({
              key: slug,
              label: eventCategoryLabel(locale, slug),
              href: `${NEW_YEAR_PATH}?category=${slug}`,
              count,
            })),
          ]}
        />
      )}

      <Container size="wide" className="py-6">
        {shows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-ink/15 bg-card/60 px-4 py-12 text-center">
            <p className="text-lg font-semibold text-ink">{t.emptyTitle}</p>
            <p className="mt-2 text-sm text-muted">{t.emptyText}</p>
          </div>
        ) : (
          <ShowTileGrid
            activeCategory={activeCategory}
            freeLabel={t.free}
            locale={locale}
            shows={newYearMosaic(shows, night)}
            showDay
          />
        )}
        <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <p className="max-w-2xl text-sm leading-relaxed text-muted">{t.note}</p>
          <Link
            href="/calendario"
            className="shrink-0 text-sm font-semibold text-coral no-underline hover:underline"
          >
            {t.fullCalendar} →
          </Link>
        </div>
      </Container>
    </main>
  );
}
