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
import { HOME_CRUMB, landingCopy } from '@/lib/landing-copy';
import { dateRangeLabel, type Landing } from '@/lib/landings';
import { absoluteUrl, listingIndexing } from '@/lib/seo';
import { breadcrumbJsonLd, faqJsonLd, itemListJsonLd } from '@/lib/structured-data';
import {
  countListedShowCategories,
  listedShowInCategory,
  rankCategoryCounts,
} from '@/lib/data/categoryCounts';
import { getWeekendShows, isEventCategory, type WeekendShow } from '@/lib/data/shows';
import { type EventCategory } from '@/lib/taxonomy';
import { santiagoDateKey, weekendWindow } from '@/lib/weekend';

// `searchParams` makes this page dynamic whatever else it does, so the filters
// are read per request. The locale still comes from the path rather than a
// cookie, which is what keeps the shared header out of the dynamic path.
export const dynamic = 'force-dynamic';

const DISPLAY_TZ = 'America/Santiago';

/** This page as the landings see it: no filter, this weekend. */
const WEEKEND_LANDING: Landing = { free: false, period: 'fin-de-semana' };

/** How many listings the ItemList names; the page itself shows all of them. */
const ITEM_LIST_LIMIT = 30;
const LOCALE_TAGS: Record<string, string> = { es: 'es-CL', en: 'en-US' };

type WeekendPageProps = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{
    category?: string;
  }>;
};

function localeTag(locale: string): string {
  return LOCALE_TAGS[locale] ?? LOCALE_TAGS.es;
}

function dayLabel(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(localeTag(locale), {
    day: 'numeric',
    month: 'short',
    weekday: 'long',
    timeZone: DISPLAY_TZ,
  })
    .format(new Date(`${iso}T12:00:00Z`))
    .replace(/\./g, '');
}

function primaryCategory(show: WeekendShow): EventCategory {
  return show.categories.find(isEventCategory) ?? 'otros';
}

export async function generateMetadata(props: WeekendPageProps): Promise<Metadata> {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const weekend = weekendWindow();
  return {
    // With the dates in it: "panoramas fin de semana 19 al 20 de diciembre" is
    // the search this page answers, and the dates are what show a reader the
    // result is this weekend's.
    title: fill(getDictionary(params.locale).weekend.metaTitle, {
      dates: dateRangeLabel(weekend.start, weekend.end, params.locale),
    }),
    // One category of the weekend is a view of it, not a page: see
    // `listingIndexing`.
    ...listingIndexing('/fin-de-semana', params.locale, {
      filtered: isEventCategory(searchParams.category),
    }),
  };
}

export default async function WeekendPage(props: WeekendPageProps) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const locale = params.locale;
  const t = getDictionary(locale).weekend;
  const activeCategory = isEventCategory(searchParams.category) ? searchParams.category : undefined;
  const weekend = weekendWindow();
  const allShows = await getWeekendShows();
  // The same rule the chips are counted with, so a category never advertises
  // a number bigger than the page behind it.
  const shows = activeCategory
    ? allShows.filter((show) => listedShowInCategory(show, activeCategory))
    : allShows;
  const counts = countListedShowCategories(allShows);
  // The questions and the structured data describe the whole weekend, which is
  // what this address is indexed as: a category filter is a view of it that
  // asks not to be indexed at all, so it carries neither.
  const questions = activeCategory
    ? []
    : landingCopy(locale, WEEKEND_LANDING, santiagoDateKey(new Date()), allShows).questions;

  return (
    <main className="min-h-screen bg-surface">
      {!activeCategory && (
        <>
          <JsonLd
            data={itemListJsonLd(
              t.title,
              allShows.slice(0, ITEM_LIST_LIMIT).map((show) => ({
                name: show.title,
                url: absoluteUrl(listedShowHref(show)),
              }))
            )}
          />
          <JsonLd data={faqJsonLd(questions)} />
          <JsonLd
            data={breadcrumbJsonLd([HOME_CRUMB, { name: t.title, path: '/fin-de-semana' }])}
          />
        </>
      )}
      <div className="bg-card py-7">
        <Container size="wide">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-sm font-bold uppercase tracking-wide text-coral">
                {dayLabel(weekend.start, locale)} - {dayLabel(weekend.end, locale)}
              </p>
              <h1 className="mt-2 font-serif text-3xl font-bold leading-tight text-ink sm:text-4xl">
                {t.title}
              </h1>
              <p className="mt-2 text-sm text-muted">
                {shows.length} {shows.length === 1 ? t.eventSingular : t.eventsCount}
              </p>
            </div>
            <Link href="/calendario" className="text-sm font-semibold text-coral no-underline hover:underline">
              {t.fullCalendar} →
            </Link>
          </div>
        </Container>
      </div>

      <EventCategoryStrip
        locale={locale}
        containerSize="wide"
        ariaLabel={t.categoriesAria}
        activeKey={activeCategory ?? 'all'}
        items={[
          { key: 'all', label: t.allCategories, href: '/fin-de-semana' },
          ...rankCategoryCounts(counts, activeCategory).map(({ category, count }) => ({
            key: category,
            label: eventCategoryLabel(locale, category),
            href: `/fin-de-semana?category=${category}`,
            count,
          })),
        ]}
      />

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
            shows={shows}
            showDay
          />
        )}

        {questions.length > 0 && (
          <section className="mt-12 max-w-3xl">
            <h2 className="text-xl font-bold text-ink">{getDictionary(locale).landings.faqTitle}</h2>
            <dl className="mt-4 flex flex-col gap-5">
              {questions.map(({ question, answer }) => (
                <div key={question}>
                  <dt className="font-semibold text-ink">{question}</dt>
                  <dd className="mt-1 text-sm leading-relaxed text-body">{answer}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </Container>
    </main>
  );
}
