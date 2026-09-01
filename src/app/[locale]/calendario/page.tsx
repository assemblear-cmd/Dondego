import Link from 'next/link';
import type { Metadata } from 'next';
import { Container } from '@/components/ui';
import { CalendarPosterTile } from '@/components/events/CalendarPosterTile';
import { CATEGORY_GLYPHS } from '@/components/shows/ShowTileGrid';
import { getDictionary, type Locale } from '@/i18n/config';
import { eventCategoryLabel, eventVibeLabel } from '@/i18n/homeNav';
import { countListedShowCategories } from '@/lib/data/categoryCounts';
import { groupCalendarDays } from '@/lib/calendar-days';
import { getCalendarShows, isEventCategory } from '@/lib/data/shows';
import { countVibes, isEventVibe, showMatchesVibe, type EventVibe } from '@/lib/event-vibes';
import { creditParts } from '@/lib/event-organizer';
import { listedShowHref } from '@/lib/event-href';
import { formatShowTime } from '@/lib/format';
import { isNativeListedShow } from '@/lib/mobile/events';
import { formatPriceLabel } from '@/lib/money';
import { EVENT_CATEGORIES, type EventCategory } from '@/lib/taxonomy';

// `searchParams` makes this page dynamic whatever else it does, so the filters
// are read per request. The locale still comes from the path rather than a
// cookie, which is what keeps the shared header out of the dynamic path.
export const dynamic = 'force-dynamic';

const DISPLAY_TZ = 'America/Santiago';
const LOCALE_TAGS: Record<string, string> = { es: 'es-CL', en: 'en-US' };

type CalendarPageProps = {
  params: { locale: Locale };
  searchParams: {
    category?: string;
    /** One of the collections in lib/event-vibes.ts — "gratis", "intelectual"… */
    vibe?: string;
  };
};

/** A chip's link: it switches its own filter and leaves the other one alone. */
function filterHref(filters: { category?: EventCategory; vibe?: EventVibe }): string {
  const params = new URLSearchParams();
  if (filters.vibe) params.set('vibe', filters.vibe);
  if (filters.category) params.set('category', filters.category);
  const query = params.toString();
  return query ? `/calendario?${query}` : '/calendario';
}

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
 * The date as the day's heading prints it: the number, then the month and the
 * weekday beside it. Three short tokens instead of the full sentence, so the
 * line stays one line on a phone.
 */
function dayParts(date: Date, locale: string): { day: string; month: string; weekday: string } {
  const tag = localeTag(locale);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(tag, { ...options, timeZone: DISPLAY_TZ }).format(date).replace(/\.$/, '');

  return {
    day: part({ day: 'numeric' }),
    month: part({ month: 'short' }),
    weekday: part({ weekday: 'short' }),
  };
}

export async function generateMetadata({ params }: CalendarPageProps): Promise<Metadata> {
  return { title: getDictionary(params.locale).calendar.metaTitle };
}

export default async function CalendarPage({ params, searchParams }: CalendarPageProps) {
  const locale = params.locale;
  const t = getDictionary(locale).calendar;
  const activeCategory = isEventCategory(searchParams.category) ? searchParams.category : undefined;
  const activeVibe = isEventVibe(searchParams.vibe) ? searchParams.vibe : undefined;
  const allShows = await getCalendarShows();
  const shows = allShows.filter(
    (show) =>
      (!activeCategory || show.categories.includes(activeCategory)) &&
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
  // the taxonomy they browse by kind. Picking one leaves the other in place,
  // so "Gratis" and "Teatro" can be asked together. An idea and a category can
  // carry the same word — "Gastronomía" is both — and the idea keeps it: it
  // reaches the listings that slug misses.
  const filters = [
    {
      key: 'all',
      label: t.allCategories,
      count: undefined as number | undefined,
      href: filterHref({}),
      active: !activeCategory && !activeVibe,
    },
    ...vibeCounts.map(({ vibe, count }) => ({
      key: `vibe:${vibe}`,
      label: eventVibeLabel(locale, vibe),
      count,
      href: filterHref({ category: activeCategory, vibe: activeVibe === vibe ? undefined : vibe }),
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
        href: filterHref({
          category: activeCategory === category ? undefined : category,
          vibe: activeVibe,
        }),
        active: activeCategory === category,
      })),
  ];

  return (
    <main className="min-h-screen bg-surface dark:bg-canvas">
      {/* Every white surface here needs its dark counterpart: the text colours
          are theme tokens that turn light in the dark theme, so a hardcoded
          white card renders white text on white. */}
      <div className="border-b border-ink/5 bg-white pb-2 pt-5 dark:border-white/10 dark:bg-card">
        <Container>
          <h1 className="text-lg font-bold text-ink sm:text-2xl">{t.title}</h1>
          <div className="mt-0.5 flex items-baseline justify-between gap-4">
            <p className="text-sm text-muted">
              {activeVibe ? `${eventVibeLabel(locale, activeVibe)} · ` : ''}
              {shows.length} {t.eventsCount}
            </p>
            <Link
              href="/teatros"
              className="shrink-0 text-sm font-semibold text-coral no-underline hover:underline"
            >
              {t.byVenue} →
            </Link>
          </div>

          {/* One line, always: the chips scroll sideways rather than wrapping
              into a second and third row on a phone. */}
          <nav
            aria-label={t.categoriesAria}
            className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:-mx-6 sm:px-6 [&::-webkit-scrollbar]:hidden"
          >
            {filters.map((filter) => (
              <Link
                key={filter.key}
                href={filter.href}
                aria-current={filter.active ? 'page' : undefined}
                className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[0.8125rem] font-semibold no-underline ${
                  filter.active
                    ? 'bg-ink text-card'
                    : 'text-muted hover:text-coral'
                }`}
              >
                {filter.label}
                {filter.count !== undefined && (
                  <span className="ml-1 hidden tabular-nums opacity-60 sm:inline">{filter.count}</span>
                )}
              </Link>
            ))}
          </nav>
        </Container>
      </div>

      <Container className="py-8">
        {days.length === 0 ? (
          <div className="rounded-lg border border-dashed border-ink/15 bg-white/60 px-4 py-10 text-center dark:border-white/15 dark:bg-card">
            <p className="text-sm text-muted">{t.empty}</p>
          </div>
        ) : (
          <div className="space-y-12">
            {days.map((day) => {
              const parts = dayParts(day.date, locale);

              return (
                <section
                  key={day.key}
                  aria-labelledby={`day-${day.key}`}
                  className="scroll-mt-24"
                >
                  {/* The date opens the day across the full width; the rail
                      under it is the category's, not the date's. */}
                  <h2 id={`day-${day.key}`}>
                    <Link
                      href={`/calendario/${day.key}`}
                      className="flex items-baseline gap-2 no-underline hover:text-coral"
                    >
                      <span className="sr-only">{formatDayHeading(day.date, locale)}</span>
                      <span aria-hidden className="text-2xl font-bold leading-none text-ink sm:text-3xl">
                        {parts.day}
                      </span>
                      <span
                        aria-hidden
                        className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-muted"
                      >
                        {parts.month} · {parts.weekday}
                      </span>
                    </Link>
                  </h2>

                  <div className="mt-4 space-y-8">
                    {day.categories.map((bucket) => (
                      // The category runs down the left edge, turned on its
                      // side, and the rule beside it draws the line every
                      // event under it belongs to.
                      <div
                        key={bucket.category}
                        className="grid grid-cols-[1.25rem_1fr] gap-x-3 sm:grid-cols-[1.5rem_1fr] sm:gap-x-4"
                      >
                        <h3 className="sticky top-24 h-max self-start whitespace-nowrap rotate-180 text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-muted [writing-mode:vertical-rl]">
                          {eventCategoryLabel(locale, bucket.category)}
                        </h3>

                        <div>
                          <span aria-hidden className="block h-px bg-ink/15 dark:bg-white/15" />

                          <ol className="mt-4 grid grid-cols-1 gap-x-4 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
                            {bucket.entries.map(({ show, ongoing }) => (
                              <li key={show.id}>
                                <CalendarPosterTile
                                  href={listedShowHref(show)}
                                  title={show.title}
                                  imageUrl={show.imageUrl}
                                  seed={show.id}
                                  glyph={CATEGORY_GLYPHS[bucket.category]}
                                  blackPoster={isNativeListedShow(show)}
                                  ariaLabel={`${show.title} — ${formatDayHeading(day.date, locale)}`}
                                  details={{
                                    // A run that opened earlier has no start
                                    // time today — printing its opening hour
                                    // would read as "starts at 11:00 tonight".
                                    time: ongoing
                                      ? t.ongoing
                                      : (show.startsAt &&
                                          formatShowTime(show.startsAt.toISOString(), locale)) ||
                                        t.tba,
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
                          </ol>
                        </div>
                      </div>
                    ))}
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
