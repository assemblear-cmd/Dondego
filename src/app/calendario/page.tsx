import Link from 'next/link';
import type { Metadata } from 'next';
import { Badge, Container, TitlePoster } from '@/components/ui';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';
import { eventCategoryLabel, eventVibeLabel, navSectionTitles } from '@/i18n/homeNav';
import { getCurrentUser } from '@/lib/auth';
import { countListedShowCategories } from '@/lib/data/categoryCounts';
import { getCalendarShows, isEventCategory, type CalendarShow } from '@/lib/data/shows';
import {
  buildVibeContext,
  countVibes,
  isEventVibe,
  showMatchesVibe,
  type EventVibe,
} from '@/lib/event-vibes';
import { getUserPreferences } from '@/lib/personalization';
import { creditParts } from '@/lib/event-organizer';
import { listedShowHref } from '@/lib/event-href';
import { formatShowTime } from '@/lib/format';
import { formatPriceLabel } from '@/lib/money';
import { EVENT_CATEGORIES, type EventCategory } from '@/lib/taxonomy';

export const dynamic = 'force-dynamic';

const DISPLAY_TZ = 'America/Santiago';
const LOCALE_TAGS: Record<string, string> = { es: 'es-CL', en: 'en-US' };

type CalendarPageProps = {
  searchParams: {
    category?: string;
    /** One of the collections in lib/event-vibes.ts — "hoy", "gratis"… */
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

type CategoryBucket = {
  category: EventCategory;
  shows: CalendarShow[];
};

type DayBucket = {
  key: string;
  date: Date;
  categories: CategoryBucket[];
};

function localeTag(locale: string): string {
  return LOCALE_TAGS[locale] ?? LOCALE_TAGS.es;
}

function chileDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: DISPLAY_TZ,
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '0000';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';

  return `${year}-${month}-${day}`;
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

function primaryCategory(show: CalendarShow): EventCategory {
  const category = show.categories.find(isEventCategory);
  return category ?? 'otros';
}

function groupByDayAndCategory(shows: CalendarShow[], forcedCategory?: EventCategory): DayBucket[] {
  const dayMap = new Map<string, { date: Date; categoryMap: Map<EventCategory, CalendarShow[]> }>();

  for (const show of shows) {
    if (!show.startsAt) continue;

    const key = chileDateKey(show.startsAt);
    const dayBucket = dayMap.get(key) ?? { date: show.startsAt, categoryMap: new Map() };
    const category = forcedCategory ?? primaryCategory(show);
    const categoryShows = dayBucket.categoryMap.get(category) ?? [];

    categoryShows.push(show);
    dayBucket.categoryMap.set(category, categoryShows);
    dayMap.set(key, dayBucket);
  }

  return [...dayMap.entries()].map(([key, bucket]) => ({
    key,
    date: bucket.date,
    categories: [...bucket.categoryMap.entries()]
      .sort(([a], [b]) => EVENT_CATEGORIES.indexOf(a) - EVENT_CATEGORIES.indexOf(b))
      .map(([category, categoryShows]) => ({ category, shows: categoryShows })),
  }));
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: getDictionary(getLocale()).calendar.metaTitle };
}

export default async function CalendarPage({ searchParams }: CalendarPageProps) {
  const locale = getLocale();
  const t = getDictionary(locale).calendar;
  const sections = navSectionTitles(locale);
  const activeCategory = isEventCategory(searchParams.category) ? searchParams.category : undefined;
  const activeVibe = isEventVibe(searchParams.vibe) ? searchParams.vibe : undefined;
  const allShows = await getCalendarShows();
  // "Para ti" is the reader's own collection, so this page — unlike the menus,
  // which are the same for everybody — resolves the collections against their
  // saved picks. The counts on the chips come from the same context, so what a
  // chip says and what the page then shows cannot disagree.
  const user = await getCurrentUser();
  const preferences = user ? await getUserPreferences(user.id) : null;
  const vibeContext = buildVibeContext(allShows, { preferences });
  const shows = allShows.filter(
    (show) =>
      (!activeCategory || show.categories.includes(activeCategory)) &&
      (!activeVibe || showMatchesVibe(show, activeVibe, vibeContext))
  );
  // The same counting the homepage strip does, over the same listing, so a
  // chip never advertises a number this page cannot show.
  const counts = countListedShowCategories(allShows);
  const vibeCounts = countVibes(allShows, vibeContext);
  const days = groupByDayAndCategory(shows, activeCategory);
  const firstDate = days[0]?.date;
  const lastDate = days[days.length - 1]?.date;

  return (
    <main className="min-h-screen bg-surface dark:bg-canvas">
      {/* Every white surface here needs its dark counterpart: the text colours
          are theme tokens that turn light in the dark theme, so a hardcoded
          white card renders white text on white. */}
      <div className="border-b border-ink/5 bg-white py-6 dark:border-white/10 dark:bg-card">
        <Container>
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <h1 className="text-2xl font-bold text-ink">{t.title}</h1>
              <p className="mt-1 text-sm text-muted">
                {activeVibe ? `${eventVibeLabel(locale, activeVibe)} · ` : ''}
                {shows.length} {t.eventsCount}
                {firstDate && lastDate ? ` · ${formatDayHeading(firstDate, locale)} - ${formatDayHeading(lastDate, locale)}` : ''}
              </p>
            </div>
            <Link href="/teatros" className="text-sm font-semibold text-coral no-underline hover:underline">
              {t.byVenue} →
            </Link>
          </div>

          {/* Two ways in, one above the other: the collections a reader browses
              by mood, then the taxonomy they browse by kind. Picking one leaves
              the other in place, so "Gratis" and "Teatro" can be asked
              together. */}
          <nav aria-label={sections.ideas} className="mt-5 flex gap-2 overflow-x-auto pb-1">
            {vibeCounts.map(({ vibe, count }) => {
              const active = activeVibe === vibe;
              return (
                <Link
                  key={vibe}
                  href={filterHref({
                    category: activeCategory,
                    vibe: active ? undefined : vibe,
                  })}
                  aria-current={active ? 'page' : undefined}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold no-underline ${
                    active
                      ? 'bg-ink text-card'
                      : 'bg-surface text-ink hover:text-coral dark:bg-white/10'
                  }`}
                >
                  {eventVibeLabel(locale, vibe)} <span className="opacity-70">{count}</span>
                </Link>
              );
            })}
          </nav>

          <nav aria-label={t.categoriesAria} className="mt-2 flex gap-2 overflow-x-auto pb-1">
            <Link
              href="/calendario"
              aria-current={!activeCategory && !activeVibe ? 'page' : undefined}
              className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold no-underline ${
                !activeCategory && !activeVibe
                  ? 'bg-coral text-white'
                  : 'bg-surface text-ink hover:text-coral dark:bg-white/10'
              }`}
            >
              {t.allCategories}
            </Link>
            {EVENT_CATEGORIES.filter((category) => (counts.get(category) ?? 0) > 0)
              .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
              .map((category) => {
              const count = counts.get(category) ?? 0;
              const active = activeCategory === category;
              return (
                <Link
                  key={category}
                  href={filterHref({
                    category: active ? undefined : category,
                    vibe: activeVibe,
                  })}
                  aria-current={active ? 'page' : undefined}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold no-underline ${
                    active
                      ? 'bg-coral text-white'
                      : 'bg-surface text-ink hover:text-coral dark:bg-white/10'
                  }`}
                >
                  {eventCategoryLabel(locale, category)} <span className="opacity-70">{count}</span>
                </Link>
              );
            })}
          </nav>
        </Container>
      </div>

      <Container className="py-8">
        {days.length === 0 ? (
          <div className="rounded-lg border border-dashed border-ink/15 bg-white/60 px-4 py-10 text-center dark:border-white/15 dark:bg-card">
            <p className="text-sm text-muted">{t.empty}</p>
          </div>
        ) : (
          <div className="space-y-8">
            {days.map((day) => (
              <section key={day.key} aria-labelledby={`day-${day.key}`} className="scroll-mt-24">
                <h2 id={`day-${day.key}`} className="text-xl font-bold capitalize text-ink">
                  <Link
                    href={`/calendario/${day.key}`}
                    className="text-ink no-underline hover:text-coral hover:underline"
                  >
                    {formatDayHeading(day.date, locale)}
                  </Link>
                </h2>

                <div className="mt-3 space-y-4">
                  {day.categories.map((bucket) => (
                    <div
                      key={bucket.category}
                      className="overflow-hidden rounded-lg border border-ink/5 bg-white dark:border-white/10 dark:bg-card"
                    >
                      <div className="flex items-center justify-between border-b border-ink/5 px-4 py-3 dark:border-white/10">
                        <h3 className="text-sm font-bold uppercase tracking-wide text-ink">
                          {eventCategoryLabel(locale, bucket.category)}
                        </h3>
                        <Badge>{bucket.shows.length}</Badge>
                      </div>

                      <ol className="divide-y divide-ink/5 dark:divide-white/10">
                        {bucket.shows.map((show) => (
                          <li
                            key={show.id}
                            className="grid gap-3 px-4 py-3 md:grid-cols-[5.5rem_1fr_auto] md:items-center"
                          >
                            <p className="text-sm font-bold text-coral">
                              {(show.startsAt && formatShowTime(show.startsAt.toISOString(), locale)) || t.tba}
                            </p>
                            {/* The row opens the event's page on DondeGO, which
                                is where the link out to the source lives. */}
                            <Link
                              href={listedShowHref(show)}
                              className="group flex min-w-0 items-center gap-3 no-underline"
                            >
                              {/* The poster does work a line of text cannot: it
                                  says what kind of evening this is before the
                                  title is read. Listings without artwork fall
                                  back to the title card the tiles use. */}
                              <span className="relative aspect-[4/3] w-20 shrink-0 overflow-hidden rounded bg-neutral-900 sm:w-24">
                                {show.imageUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={show.imageUrl}
                                    alt=""
                                    loading="lazy"
                                    className="absolute inset-0 h-full w-full object-cover"
                                  />
                                ) : (
                                  <TitlePoster title={show.title} />
                                )}
                              </span>
                              <div className="min-w-0">
                                <h4 className="font-semibold leading-snug text-ink group-hover:text-coral group-hover:underline">
                                  {show.title}
                                </h4>
                                {/* The same credit the tiles print: the
                                    organisation running the event, then the
                                    room. See lib/event-organizer.ts. */}
                                <p className="mt-0.5 text-sm text-muted">
                                  {creditParts(show).join(' · ')}
                                </p>
                              </div>
                            </Link>
                            <div className="flex items-center gap-3 md:justify-end">
                              <span className="text-sm font-medium text-ink">
                                {formatPriceLabel(show.priceCents, show.currency, {
                                  freeLabel: t.free,
                                  fallbackText: show.priceText,
                                })}
                              </span>
                              <Link
                                href={listedShowHref(show)}
                                className="text-sm font-semibold text-coral no-underline hover:underline"
                              >
                                {t.tickets} →
                              </Link>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </Container>
    </main>
  );
}
