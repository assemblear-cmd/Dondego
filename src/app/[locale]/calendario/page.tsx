import Link from 'next/link';
import type { Metadata } from 'next';
import { Container } from '@/components/ui';
import { CalendarPosterTile } from '@/components/events/CalendarPosterTile';
import { EventCategoryStrip } from '@/components/events/EventCategoryStrip';
import { HeaderCalendarPicker } from '@/components/layout/HeaderCalendarPicker';
import { CATEGORY_GLYPHS } from '@/components/shows/ShowTileGrid';
import { getDictionary, type Locale } from '@/i18n/config';
import { listingIndexing } from '@/lib/seo';
import { eventCategoryLabel, eventVibeLabel } from '@/i18n/homeNav';
import { calendarFilterHref, readCalendarFilter } from '@/lib/calendar-filters';
import { countListedShowCategories, listedShowInCategory } from '@/lib/data/categoryCounts';
import { groupCalendarDays } from '@/lib/calendar-days';
import { getCalendarShows } from '@/lib/data/shows';
import { countVibes, isEventVibe, showMatchesVibe } from '@/lib/event-vibes';
import { creditParts } from '@/lib/event-organizer';
import { listedShowHref } from '@/lib/event-href';
import { formatShowTime } from '@/lib/format';
import { isNativeListedShow } from '@/lib/mobile/events';
import { formatPriceLabel } from '@/lib/money';
import { EVENT_CATEGORIES } from '@/lib/taxonomy';

// `searchParams` makes this page dynamic whatever else it does, so the filters
// are read per request. The locale still comes from the path rather than a
// cookie, which is what keeps the shared header out of the dynamic path.
export const dynamic = 'force-dynamic';

const DISPLAY_TZ = 'America/Santiago';
const LOCALE_TAGS: Record<string, string> = { es: 'es-CL', en: 'en-US' };

type CalendarPageProps = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{
    /** A taxonomy slug from lib/taxonomy.ts — "concierto", "obra-de-teatro"… */
    category?: string;
    /** One of the collections in lib/event-vibes.ts — "gratis", "intelectual"… */
    vibe?: string;
  }>;
};

function localeTag(locale: string): string {
  return LOCALE_TAGS[locale] ?? LOCALE_TAGS.es;
}

function formatDayHeading(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(localeTag(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: DISPLAY_TZ,
  }).format(date);
}

/**
 * The date as the day's heading prints it: the weekday, the number, the month.
 * Whole words, not abbreviations — the heading is the reader's only landmark
 * in a list that runs for weeks, and "vie" is easy to read past.
 */
function dayParts(date: Date, locale: string): { day: string; month: string; weekday: string } {
  const tag = localeTag(locale);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(tag, { ...options, timeZone: DISPLAY_TZ }).format(date).replace(/\.$/, '');

  return {
    day: part({ day: 'numeric' }),
    month: part({ month: 'long' }),
    weekday: part({ weekday: 'long' }),
  };
}

/**
 * How many posters a category band shows before it hands the rest to its More
 * button. The band is two rows deep at every width, filled left to right, so
 * the cap is twice the number of columns — one cell short of it when there is
 * more to show, because the button takes that last cell itself.
 *
 * Column counts here must match the grid's own `grid-cols-*` classes below.
 */
const BAND_COLUMNS = [2, 3, 4, 5];

function bandCap(total: number, columns: number): number {
  const full = columns * 2;
  return total <= full ? total : full - 1;
}

/**
 * The `hidden`/`xx:block` pair a tile needs to appear only from the width that
 * has room for it. Nothing for a tile the narrowest band already shows.
 */
const TILE_REVEAL = ['', 'hidden sm:block', 'hidden md:block', 'hidden lg:block'];

/** Where the More button stops: the first width whose band holds everything. */
const BUTTON_HIDE = ['hidden', 'sm:hidden', 'md:hidden', 'lg:hidden'];

export async function generateMetadata(props: CalendarPageProps): Promise<Metadata> {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { locale } = params;
  const { metaTitle } = getDictionary(locale).calendar;
  // Read with the page's own rule, so the address is described as exactly what
  // it lists: a filter the page ignores leaves this the whole calendar.
  const { vibe, category } = readCalendarFilter(searchParams);
  const filterLabel = vibe
    ? eventVibeLabel(locale, vibe)
    : category
      ? eventCategoryLabel(locale, category)
      : null;

  return {
    // A filtered view says so in its own name. Under the calendar's title it
    // was the calendar to anything that read no further than that — which is
    // how a link reading "the events calendar" came to open on one category.
    title: filterLabel ? `${filterLabel} — ${metaTitle}` : metaTitle,
    ...listingIndexing('/calendario', locale, { filtered: filterLabel !== null }),
  };
}

export default async function CalendarPage(props: CalendarPageProps) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const locale = params.locale;
  const t = getDictionary(locale).calendar;
  // One filter at a time — see lib/calendar-filters.ts for why the ideas and
  // the categories cannot stack.
  const { vibe: activeVibe, category: activeCategory } = readCalendarFilter(searchParams);
  const allShows = await getCalendarShows();
  const shows = allShows.filter(
    (show) =>
      (!activeCategory || listedShowInCategory(show, activeCategory)) &&
      (!activeVibe || showMatchesVibe(show, activeVibe))
  );
  // The same counting the homepage strip does, over the same listing, so a
  // chip never advertises a number this page cannot show.
  const counts = countListedShowCategories(allShows);
  const vibeCounts = countVibes(allShows);
  // Runs that opened before today are folded into today rather than filed
  // under a date that has already passed — see lib/calendar-days.ts.
  const days = groupCalendarDays(shows, { now: new Date(), forcedCategory: activeCategory });

  // Both ways in on one line: the collections a reader browses by mood, then
  // the taxonomy they browse by kind. They are alternatives, not layers —
  // picking either one replaces whatever was on. An idea and a category can
  // carry the same word — "Gastronomía" is both — and the idea keeps it: it
  // reaches the listings that slug misses.
  const filters = [
    {
      key: 'all',
      label: t.allCategories,
      count: undefined as number | undefined,
      href: calendarFilterHref(),
      active: !activeCategory && !activeVibe,
    },
    ...vibeCounts.map(({ vibe, count }) => ({
      key: `vibe:${vibe}`,
      label: eventVibeLabel(locale, vibe),
      count,
      href: calendarFilterHref(activeVibe === vibe ? undefined : { vibe }),
      active: activeVibe === vibe,
    })),
    ...EVENT_CATEGORIES.filter(
      (category) => (counts.get(category) ?? 0) > 0 && !isEventVibe(category)
    )
      .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
      .map((category) => ({
        key: `category:${category}`,
        label: eventCategoryLabel(locale, category),
        count: counts.get(category) ?? 0,
        href: calendarFilterHref(activeCategory === category ? undefined : { category }),
        active: activeCategory === category,
      })),
  ];

  // The filter the reader is inside, in words. It is printed with the page
  // title and again under every date, so it is still in sight after the bar of
  // categories has scrolled away.
  const activeFilterLabel = activeVibe
    ? eventVibeLabel(locale, activeVibe)
    : activeCategory
      ? eventCategoryLabel(locale, activeCategory)
      : null;

  return (
    <main className="min-h-screen bg-surface dark:bg-canvas">
      {/* Every white surface here needs its dark counterpart: the text colours
          are theme tokens that turn light in the dark theme, so a hardcoded
          white card renders white text on white. */}
      <div className="bg-white pb-4 pt-5 dark:bg-card">
        <Container size="wide">
          <h1 className="text-lg font-bold text-ink sm:text-2xl">{t.title}</h1>
          {activeFilterLabel && (
            <p className="mt-0.5 text-sm font-semibold text-coral">{activeFilterLabel}</p>
          )}
        </Container>
      </div>

      {/* The same bar the rest of the site files its categories under, so the
          row a reader met on the homepage is the row that filters here. */}
      <EventCategoryStrip
        locale={locale}
        containerSize="wide"
        ariaLabel={t.categoriesAria}
        activeKey={filters.find((filter) => filter.active)?.key}
        items={filters.map(({ key, label, href, count }) => ({ key, label, href, count }))}
      />

      <Container size="wide" className="py-8">
        {days.length === 0 ? (
          <div className="rounded-lg border border-dashed border-ink/15 bg-white/60 px-4 py-10 text-center dark:border-white/15 dark:bg-card">
            <p className="text-sm text-muted">{t.empty}</p>
          </div>
        ) : (
          <div className="space-y-12">
            {days.map((day, index) => {
              const parts = dayParts(day.date, locale);

              return (
                <section
                  key={day.key}
                  aria-labelledby={`day-${day.key}`}
                  className="scroll-mt-16"
                >
                  {/* The date sits in the middle of the page, over the day it
                      names, and stays pinned under the site header for as long
                      as that day is on screen: a day can run to several
                      screens, and a date parked in the corner had scrolled
                      away long before the reader wondered which one this was.
                      The surface is solid, not blurred — a backdrop filter
                      would turn this bar into the containing block of the
                      picker's `fixed` panel and trap it on a phone. Only the
                      day that opens the list carries the picker: repeating it
                      down every date turned a reading column into a column of
                      buttons, and one door into the calendar is enough. */}
                  <div
                    className={`sticky top-16 -mx-4 bg-surface px-4 py-2 dark:bg-canvas sm:-mx-6 sm:px-6 ${
                      index === 0 ? 'z-30' : 'z-20'
                    }`}
                  >
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-4">
                      <span aria-hidden className="h-px bg-ink/15 dark:bg-white/15" />

                      <div className="flex items-center gap-1">
                        {/* Balances the picker on the other side, so it is the
                            date that is centred and not the date plus a button. */}
                        {index === 0 && <span aria-hidden className="w-8 shrink-0" />}

                        <h2 id={`day-${day.key}`} className="min-w-0">
                          <Link
                            href={`/calendario/${day.key}`}
                            className="flex items-baseline gap-2 text-ink no-underline hover:text-coral"
                          >
                            <span className="sr-only">{formatDayHeading(day.date, locale)}</span>
                            <span
                              aria-hidden
                              className="text-xs font-bold uppercase tracking-[0.12em] sm:text-sm"
                            >
                              {parts.weekday}
                            </span>
                            <span aria-hidden className="text-3xl font-extrabold leading-none sm:text-4xl">
                              {parts.day}
                            </span>
                            <span
                              aria-hidden
                              className="text-xs font-bold uppercase tracking-[0.12em] sm:text-sm"
                            >
                              {parts.month}
                            </span>
                          </Link>
                        </h2>

                        {index === 0 && (
                          <HeaderCalendarPicker
                            locale={locale}
                            label={t.pickDate}
                            panelAlign="center"
                            buttonClassName="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-white hover:text-coral dark:hover:bg-white/10 [&>svg]:h-[1.15rem] [&>svg]:w-[1.15rem]"
                          />
                        )}
                      </div>

                      <span aria-hidden className="h-px bg-ink/15 dark:bg-white/15" />
                    </div>

                    {activeFilterLabel && (
                      <p className="mt-1 text-center text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-coral">
                        {activeFilterLabel}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 space-y-8">
                    {day.categories.map((bucket) => {
                      // How many of this category's posters each width shows.
                      const caps = BAND_COLUMNS.map((columns) =>
                        bandCap(bucket.entries.length, columns)
                      );

                      return (
                        // The category runs down the left edge, turned on its
                        // side, and the rule beside it draws the line every
                        // event under it belongs to. It rides just below the
                        // pinned date, so the two together always say which
                        // day and which kind of event is on screen.
                        <div
                          key={bucket.category}
                          className="grid grid-cols-[1.25rem_1fr] gap-x-3 sm:grid-cols-[1.5rem_1fr] sm:gap-x-4"
                        >
                          <h3
                            className={`sticky h-max self-start whitespace-nowrap rotate-180 text-xs font-bold uppercase tracking-[0.18em] text-ink [writing-mode:vertical-rl] sm:text-sm ${
                              activeFilterLabel ? 'top-36' : 'top-32'
                            }`}
                          >
                            {eventCategoryLabel(locale, bucket.category)}
                          </h3>

                          {/* `min-w-0`: without it the grid column is sized by
                              the band's whole content and it overflows the page
                              instead of fitting inside it. */}
                          <div className="min-w-0">
                            <span aria-hidden className="block h-px bg-ink/15 dark:bg-white/15" />

                            {/* One band per category: the posters fill the line
                                across the screen and only then drop to a second,
                                two rows at most. What is left over is behind the
                                button that ends the band — a day with eighty
                                events was eighty screens of scrolling before the
                                next date, and a sideways scroller hid the same
                                events behind a gesture nobody makes. */}
                            <ol className="mt-4 grid list-none grid-cols-2 gap-x-3 gap-y-6 p-0 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-5">
                              {bucket.entries.slice(0, caps[3]).map(({ show, ongoing }, index) => (
                                <li
                                  key={show.id}
                                  // The narrowest band that has room for this
                                  // tile is the width it appears at.
                                  className={TILE_REVEAL[caps.findIndex((cap) => index < cap)]}
                                >
                                  <CalendarPosterTile
                                    href={listedShowHref(show)}
                                    title={show.title}
                                    imageUrl={show.imageUrl}
                                    seed={show.id}
                                    glyph={CATEGORY_GLYPHS[bucket.category]}
                                    blackPoster={isNativeListedShow(show)}
                                    ariaLabel={`${show.title} — ${formatDayHeading(day.date, locale)}`}
                                    details={{
                                      // An exact hour or nothing at all. A run
                                      // that opened earlier has no start time
                                      // today — printing its opening hour would
                                      // read as "starts at 11:00 tonight" — and
                                      // a source that published only a date
                                      // never said an hour to print.
                                      time: ongoing
                                        ? null
                                        : (show.startsAt &&
                                            formatShowTime(show.startsAt.toISOString(), locale)) ||
                                          null,
                                      // The same credit the tiles print: the
                                      // organisation running the event, then the
                                      // room.
                                      place: creditParts(show).join(' · ') || null,
                                      price:
                                        formatPriceLabel(show.priceCents, show.currency, {
                                          freeLabel: t.free,
                                          fallbackText: show.priceText,
                                        }) || null,
                                    }}
                                  />
                                </li>
                              ))}

                              {/* Ends the line inside the screen, where the
                                  sideways scroller used to end on a poster cut
                                  in half by the edge of the page. It is dropped
                                  at the first width whose two rows already hold
                                  the whole category. */}
                              {bucket.entries.length > caps[0] && (
                                <li className={BUTTON_HIDE[caps.findIndex((cap) => bucket.entries.length <= cap)] ?? ''}>
                                  <Link
                                    href={`/calendario/${day.key}?category=${bucket.category}`}
                                    className="flex aspect-[4/3] items-center justify-center gap-1 border border-dashed border-ink/25 text-sm font-extrabold uppercase tracking-[0.07em] text-muted no-underline transition-colors hover:border-coral hover:text-coral dark:border-white/25 dark:hover:border-coral"
                                  >
                                    {t.more}
                                    <span aria-hidden>→</span>
                                  </Link>
                                </li>
                              )}
                            </ol>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </Container>
    </main>
  );
}
