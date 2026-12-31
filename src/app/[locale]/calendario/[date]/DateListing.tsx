import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Container } from '@/components/ui';
import { DateStrip, type DayChip } from '@/components/home/DateStrip';
import { EventCategoryStrip } from '@/components/events/EventCategoryStrip';
import { ShowTileGrid } from '@/components/shows/ShowTileGrid';
import { getDictionary, type Locale } from '@/i18n/config';
import { localeAlternates, localePath } from '@/lib/seo';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { isDatePageKey } from '@/lib/calendar-window';
import { dateMetaDescription, dateMetaTitle } from '@/lib/date-copy';
import {
  countListedShowCategories,
  listedShowInCategory,
  rankCategoryCounts,
} from '@/lib/data/categoryCounts';
import { getShowsForDate } from '@/lib/data/shows';
import { newYearNight, withNewYearCovers } from '@/lib/new-year';
import { santiagoMidnight } from '@/lib/weekend';
import type { EventCategory } from '@/lib/taxonomy';
import { addDaysToKey } from '@/lib/weekend';

// One day of the calendar, as both of its routes draw it: the whole day at
// /calendario/[date], and the same day narrowed to a category one segment
// deeper. Neither route reads the request, so each renders once and is served
// from the cache until it goes stale — see the note in ./page.tsx.

const DISPLAY_TZ = 'America/Santiago';
const LOCALE_TAGS: Record<string, string> = { es: 'es-CL', en: 'en-US' };

function localeTag(locale: string): string {
  return LOCALE_TAGS[locale] ?? LOCALE_TAGS.es;
}

function dateHeading(dateKey: string, locale: string): string {
  const heading = new Intl.DateTimeFormat(localeTag(locale), {
    day: 'numeric',
    month: 'long',
    weekday: 'long',
    year: 'numeric',
    timeZone: DISPLAY_TZ,
  }).format(new Date(`${dateKey}T12:00:00Z`));

  return heading.charAt(0).toLocaleUpperCase(localeTag(locale)) + heading.slice(1);
}

function dateStripDays(dateKey: string, locale: string): DayChip[] {
  const tag = localeTag(locale);
  const dayFmt = new Intl.DateTimeFormat(tag, { day: 'numeric', timeZone: DISPLAY_TZ });
  const monthFmt = new Intl.DateTimeFormat(tag, { month: 'short', timeZone: DISPLAY_TZ });
  const weekdayFmt = new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: DISPLAY_TZ });
  const strip = (value: string) => value.replace(/\.$/, '');

  return (
    Array.from({ length: 7 }, (_, i) => addDaysToKey(dateKey, i - 3))
      // The strip never offers a day that has no page: at the edge of the
      // window it simply gets shorter, so nothing here leads to a 404 and a
      // crawler following it runs out of days.
      .filter((iso) => isDatePageKey(iso))
      .map((iso) => {
        const date = new Date(`${iso}T12:00:00Z`);
        const dow = date.getUTCDay();

        return {
          iso,
          day: dayFmt.format(date),
          month: strip(monthFmt.format(date)),
          weekday: strip(weekdayFmt.format(date)),
          isWeekend: dow === 0 || dow === 6,
        };
      })
  );
}

export async function dateMetadata(locale: Locale, date: string): Promise<Metadata> {
  // Checked before anything is read, as the page itself does.
  if (!isDatePageKey(date)) return { title: getDictionary(locale).datePage.metaTitle };

  // The same cached read the page makes, so the description costs no query.
  const title = dateMetaTitle(locale, date);
  const description = dateMetaDescription(locale, date, await getShowsForDate(date));

  return {
    title,
    description,
    // The category filter is a view of the same day, not another page.
    alternates: localeAlternates(`/calendario/${date}`, locale),
    openGraph: { title, description, url: localePath(`/calendario/${date}`, locale) },
  };
}

export async function DateListing({
  locale,
  date,
  category: activeCategory,
}: {
  locale: Locale;
  date: string;
  category?: EventCategory;
}) {
  // Checked before anything is read, so a day outside the window costs a 404
  // and not a query.
  if (!isDatePageKey(date)) notFound();

  const t = getDictionary(locale).datePage;
  const allShows = await getShowsForDate(date);
  // The same rule the chips are counted with, so a category never advertises
  // a number bigger than the page behind it — a listing that declares no
  // category of its own is counted under "otros" and has to be found there.
  const shows = activeCategory
    ? allShows.filter((show) => listedShowInCategory(show, activeCategory))
    : allShows;
  const counts = countListedShowCategories(allShows);
  const title = dateHeading(date, locale);
  const days = dateStripDays(date, locale);

  return (
    <main className="min-h-screen bg-surface dark:bg-canvas">
      <div className="bg-white py-7 text-[#1E0A3C] dark:bg-card dark:text-white">
        <Container size="wide">
          {/* Same row shape as the homepage's WhereToGo: heading on the left,
              the 7-day strip on the right — so picking a date from the home
              page leaves the strip where the eye already found it. */}
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-bold uppercase tracking-wide text-coral">{t.eyebrow}</p>
              <h1 className="mt-2 font-serif text-3xl font-bold leading-tight text-[#1E0A3C] sm:text-4xl dark:text-white">
                {title}
              </h1>
              <p className="mt-2 text-sm text-[#6F7287] dark:text-white/70">
                {shows.length} {shows.length === 1 ? t.eventSingular : t.eventsCount}
              </p>
            </div>
            <DateStrip days={days} ariaLabel={t.pickDateAria} selectedIso={date} />
          </div>
        </Container>
      </div>

      <EventCategoryStrip
        locale={locale}
        containerSize="wide"
        ariaLabel={t.categoriesAria}
        activeKey={activeCategory ?? 'all'}
        items={[
          { key: 'all', label: t.allCategories, href: `/calendario/${date}` },
          ...rankCategoryCounts(counts, activeCategory).map(({ category, count }) => ({
            key: category,
            label: eventCategoryLabel(locale, category),
            href: `/calendario/${date}?category=${category}`,
            count,
          })),
        ]}
      />

      <Container size="wide" className="py-6">
        {shows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#1E0A3C]/15 bg-white/70 px-4 py-12 text-center dark:border-white/15 dark:bg-card">
            <p className="text-lg font-semibold text-[#1E0A3C] dark:text-white">{t.emptyTitle}</p>
            <p className="mt-2 text-sm text-[#6F7287] dark:text-white/70">{t.emptyText}</p>
          </div>
        ) : (
          <ShowTileGrid
            activeCategory={activeCategory}
            freeLabel={t.free}
            locale={locale}
            shows={withNewYearCovers(shows, newYearNight(santiagoMidnight(date)))}
          />
        )}
      </Container>
    </main>
  );
}
