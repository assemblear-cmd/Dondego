import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { NOW_REVALIDATE_SECONDS, cachedListing } from '@/lib/data/cache';
import {
  currentShowWhere,
  listableShowWhere,
  showsInRangeWhere,
  upcomingShowWhere,
} from '@/lib/data/showFilters';
import { searchEventIds, searchShowIds } from '@/lib/data/searchSql';
import { hasDirectLink } from '@/lib/data/showQuery';
import { LEGACY_EVENT_CATEGORY_MAP } from '@/lib/event-categories';
import { isInEnglish } from '@/lib/event-language';
import {
  CATEGORY_DESCRIPTION_CHARS,
  describesFilm,
  ENGLISH_CATEGORY,
  EVENT_CATEGORIES,
  inEventCategory,
  isEventCategory,
  kindsOf,
  normalizeEventCategories,
  type EventCategory,
} from '@/lib/taxonomy';
import { distinctNewYearEvents, isNewYearEvent, newYearNight } from '@/lib/new-year';
import { dateKeyRange, isDateKey, santiagoMidnight, weekendDateRange } from '@/lib/weekend';
import { eventOrganizer } from '@/lib/event-organizer';
import { renderableCoverImage } from '@/lib/cover-image';
import { sourcePriceIsFree } from '@/lib/money';
import { searchTerms } from '@/lib/search-text';

const CALENDAR_LOOKAHEAD_DAYS = 31;

export type ListedShow = {
  id: string;
  title: string;
  startsAt: Date | null;
  /**
   * When the run finishes, for the listings that carry it. A month-long
   * exhibition and a one-night concert both have a `startsAt`; only this tells
   * them apart, which is what the "last chance" collection is about.
   */
  endsAt?: Date | null;
  venue: string | null;
  /** Our own word for what it is — not the source's, which is `sourceGenre`. */
  category: string;
  categories: string[];
  /**
   * The genre in the source's words ("Reggaetón", "Música"), or null when it
   * stated none and `category` is only what we made of the title.
   */
  sourceGenre?: string | null;
  priceText: string | null;
  priceCents: number | null;
  isFree?: boolean;
  currency: string;
  sourceUrl: string | null;
  imageUrl: string | null;
  /**
   * Who is putting the event on, ready to print. Resolved by
   * `src/lib/event-organizer.ts`, so a listing scraped through a ticketing
   * platform credits the organisation running it rather than the platform.
   */
  organizer?: { name: string; verified?: boolean } | null;
  theater: {
    name: string;
    slug?: string | null;
    website: string | null;
    eventSources?: string[];
    city?: string;
    categories?: string[];
  };
};

const CINEMA_EVENT_RE =
  /\b(cine|cinema|film(?:e|es)?|pel[ií]culas?|documentales?|cortometrajes?|largometrajes?)\b|short\s+film|feature\s+film|film\s+festival|festival\s+(?:de\s+)?cine|muestra\s+(?:de\s+)?cine|ciclo\s+(?:de\s+)?cine|funci[oó]n\s+(?:de\s+)?cine|cartelera\s+(?:de\s+)?cine|premier(?:e)?\s+(?:de\s+)?(?:cine|pel[ií]cula|film)|estreno\s+(?:de\s+)?(?:cine|pel[ií]cula|film)/i;

function categorySignalText(show: { title?: string | null; description?: string | null; category?: string | null }) {
  // Same signal the scrapers categorise on, so what a row would be stored as
  // and what it reads as never drift apart.
  return [show.category, show.title, show.description?.slice(0, CATEGORY_DESCRIPTION_CHARS)]
    .filter(Boolean)
    .join(' ');
}

type CategorySignalShow = {
  title?: string | null;
  description?: string | null;
  category?: string | null;
  /** LOCATION_CATEGORIES of the source venue, when the listing was scraped. */
  venueCategories?: readonly string[];
};

function hasCinemaSignal(show: CategorySignalShow) {
  // A screening room showing films is itself the cinema signal. Without this the
  // guard below discarded the `cine` those listings had earned — a synopsis
  // rarely contains the word "cine" — and the Cineteca's whole calendar read as
  // "otros" however it was stored.
  if (show.venueCategories?.includes('cine')) return true;
  // So are a film's credits, for one shown at a hall sold through a ticketera.
  if (describesFilm(show.description)) return true;
  return CINEMA_EVENT_RE.test(categorySignalText(show));
}

function uniqueEventCategories(categories: string[]): EventCategory[] {
  const unique: EventCategory[] = [];
  for (const category of categories) {
    if (isEventCategory(category) && !unique.includes(category)) unique.push(category);
  }
  return unique;
}

function finalEventCategories(show: CategorySignalShow, candidates: string[]): EventCategory[] {
  const cinema = hasCinemaSignal(show);
  const inferred = normalizeEventCategories(categorySignalText(show));
  const withoutBadCinema = uniqueEventCategories(candidates).filter((category) => category !== 'cine' || cinema);
  const categories = cinema
    ? uniqueEventCategories([
        'cine',
        ...withoutBadCinema.filter((category) => category !== 'obra-de-teatro'),
        ...inferred.filter((category) => category === 'cine' || category === 'festival'),
      ])
    : withoutBadCinema;

  // The language goes last, after a kind that is always there: an energy
  // summit nobody could classify stays under "Otros" and is in English too.
  const kinds = kindsOf(categories);
  const listed: EventCategory[] = kinds.length > 0 ? kinds : ['otros'];
  const english =
    candidates.includes(ENGLISH_CATEGORY) ||
    isInEnglish({
      title: show.title,
      description: show.description,
      film: listed.includes('cine'),
    });

  return english ? [...listed, ENGLISH_CATEGORY] : listed;
}

/**
 * Normalized taxonomy categories for a native organizer Event row (legacy
 * Eventbrite-style categories are mapped, free-text ones inferred). Exported
 * for preference-based reordering of native event lists.
 */
function eventCategories(event: { category: string; title?: string | null; description?: string | null }): EventCategory[] {
  const category = event.category;
  // An organizer picks one category, and "in English" says nothing about what
  // the event is, so the kind is read off its own words.
  if (category === ENGLISH_CATEGORY) {
    const kinds = normalizeEventCategories(
      categorySignalText({ title: event.title, description: event.description })
    );
    return finalEventCategories(event, [...kinds, ENGLISH_CATEGORY]);
  }
  const candidates = isEventCategory(category)
    ? [category]
    : LEGACY_EVENT_CATEGORY_MAP[category]
      ? [LEGACY_EVENT_CATEGORY_MAP[category]]
      : normalizeEventCategories(category);

  return finalEventCategories(event, candidates);
}

function showCategories(
  show: CategorySignalShow & { title: string; category: string | null; categories: string[] }
): EventCategory[] {
  const candidates = show.categories.length > 0 ? show.categories : show.category ? normalizeEventCategories(show.category) : [];
  return finalEventCategories(show, candidates);
}

/** What the scrape stores as a row's `category` when the source stated none. */
const NO_SOURCE_GENRE = 'teatro';

function scrapedShowToListedShow(
  show: Omit<ListedShow, 'category' | 'categories' | 'isFree' | 'organizer'> & {
    description?: string | null;
    category: string | null;
    categories: string[];
  }
): ListedShow {
  const { description: _description, ...listedShow } = show;
  const categories = showCategories({ ...show, venueCategories: show.theater.categories });
  const organizer = eventOrganizer(show);
  return {
    ...listedShow,
    // Whatever the source printed is only a cover if a browser can load it.
    // Rows stored before `scrapedCoverImage` started guarding the scrape hold
    // relative paths, which resolve against dondego.cl and draw the 404 page
    // into the tile; dropped here, they get the placeholder instead.
    imageUrl: renderableCoverImage(show.imageUrl),
    category: categories[0] ?? 'otros',
    categories,
    sourceGenre: show.category === NO_SOURCE_GENRE ? null : show.category,
    organizer: organizer ? { name: organizer } : null,
    isFree:
      (show.priceCents != null && show.priceCents <= 0) || sourcePriceIsFree(show.priceText),
  };
}

function cheapestTicket(ticketTypes: { priceCents: number; currency: string }[]) {
  if (ticketTypes.length === 0) return { priceCents: null, currency: 'CLP' };
  const cheapest = [...ticketTypes].sort((a, b) => a.priceCents - b.priceCents)[0];
  return { priceCents: cheapest.priceCents, currency: cheapest.currency };
}

function organizerEventToListedShow(event: {
  id: string;
  title: string;
  startsAt: Date;
  endsAt?: Date | null;
  venue: string;
  category: string;
  description: string;
  coverImage: string;
  isFree: boolean;
  ticketTypes: { priceCents: number; currency: string }[];
  organization: { name: string; verificationStatus: string } | null;
  organizer: { name: string | null } | null;
}): ListedShow {
  const categories = eventCategories(event);
  const price = cheapestTicket(event.ticketTypes);
  // An event published under an organization page is that page's; otherwise the
  // account that published it is the organizer, under its own name.
  const organizerName = event.organization?.name?.trim() || event.organizer?.name?.trim() || null;

  return {
    organizer: organizerName
      ? { name: organizerName, verified: event.organization?.verificationStatus === 'VERIFIED' }
      : null,
    id: event.id,
    title: event.title,
    startsAt: event.startsAt,
    endsAt: event.endsAt ?? null,
    venue: event.venue,
    category: categories[0],
    categories,
    priceText: null,
    priceCents: price.priceCents,
    isFree: event.isFree,
    currency: price.currency,
    sourceUrl: `/events/${event.id}`,
    imageUrl: event.coverImage,
    theater: {
      name: event.venue,
      slug: null,
      website: null,
      eventSources: [],
      city: 'Santiago',
      categories: [],
    },
  };
}

function sortListedShows(a: ListedShow, b: ListedShow) {
  const aTime = a.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const bTime = b.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
  if (aTime !== bTime) return aTime - bTime;
  return a.title.localeCompare(b.title);
}

/**
 * Orders an open-ended listing by the next date that matters to a reader: the
 * day something starts, or, for a run already under way, the day it closes.
 *
 * Sorted by start alone, the runs would lead every listing by being the
 * oldest, and a football membership opened last June would head the page. By
 * its closing day an exhibition in its last week still comes near the top, and
 * a pass valid for another six months waits its turn.
 */
export function byNextDate(now: Date) {
  const nextDate = (show: Pick<ListedShow, 'startsAt' | 'endsAt'>): number => {
    if (!show.startsAt) return Number.MAX_SAFE_INTEGER;
    if (show.startsAt < now && show.endsAt && show.endsAt >= now) return show.endsAt.getTime();
    return show.startsAt.getTime();
  };
  return (a: ListedShow, b: ListedShow): number =>
    nextDate(a) - nextDate(b) || a.title.localeCompare(b.title);
}

// Where a day's mosaic gets its character from.
//
// A listing keeps a run for every day it covers (see `showsInRangeWhere`), so a
// month-long exhibition is on all thirty date pages. Ordered by start time
// alone those runs take the big tiles every single day, and 2, 3, 4 August
// come out looking like the same page. Rank by how much of the event belongs
// to the day being shown instead: what happens only today opens the mosaic,
// what opens today but carries on comes next, and what has been running since
// before today fills the small tiles. Each day then leads with what is
// actually particular to it.
export const DAY_MOSAIC_RANK = { onlyToday: 0, opensToday: 1, ongoing: 2 } as const;

export function dayMosaicRank(
  show: { startsAt: Date | null; endsAt: Date | null },
  range: { start: Date; endExclusive: Date }
): number {
  // No start time, or started on an earlier day: a run the reader has already
  // been offered.
  if (!show.startsAt || show.startsAt < range.start) return DAY_MOSAIC_RANK.ongoing;
  // Opens today and is still on tomorrow. New, but it will lead another day too.
  if (show.endsAt && show.endsAt >= range.endExclusive) return DAY_MOSAIC_RANK.opensToday;
  return DAY_MOSAIC_RANK.onlyToday;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

async function getPublishedOrganizerEvents(options: {
  startsAtGte: Date;
  startsAtLt?: Date;
  category?: EventCategory;
  take: number;
  /** Search hit ids; an empty array means the search matched no native event. */
  ids?: string[];
  /** Overrides the Santiago default when a visitor searches another city. */
  city?: string;
}) {
  const events = await prisma.event.findMany({
    where: {
      status: 'PUBLISHED',
      isPublished: true,
      // `contains` is case-SENSITIVE on PostgreSQL, so a visitor typing
      // "santiago" has to match "Santiago" the same way /api/events does.
      city: { contains: options.city?.trim() || 'Santiago', mode: 'insensitive' },
      ...(options.ids ? { id: { in: options.ids } } : {}),
      startsAt: {
        gte: options.startsAtGte,
        ...(options.startsAtLt ? { lt: options.startsAtLt } : {}),
      },
    },
    select: {
      id: true,
      title: true,
      description: true,
      startsAt: true,
      endsAt: true,
      venue: true,
      category: true,
      coverImage: true,
      isFree: true,
      ticketTypes: {
        where: { status: { in: ['ACTIVE', 'SOLD_OUT'] } },
        select: { priceCents: true, currency: true },
      },
      // Who the tile credits: the organization page when the event runs under
      // one, the publishing account otherwise.
      organization: { select: { name: true, verificationStatus: true } },
      organizer: { select: { name: true } },
    },
    orderBy: [{ startsAt: 'asc' }, { title: 'asc' }],
    take: options.take,
  });

  const listed = events.map(organizerEventToListedShow);
  const category = options.category;
  return category ? listed.filter((event) => inEventCategory(event.categories, category)) : listed;
}

// Eventbrite-style flat feed: upcoming Santiago theater shows from the scraped
// aggregator, date-sorted. Shows with no known date sort first (TBA).
async function loadUpcomingShows() {
  const now = new Date();

  const [shows, organizerEvents] = await Promise.all([
    prisma.show.findMany({
      where: upcomingShowWhere(now),
      select: {
        id: true,
        title: true,
        description: true,
        startsAt: true,
        endsAt: true,
        venue: true,
        category: true,
        categories: true,
        priceText: true,
        priceCents: true,
        currency: true,
        sourceUrl: true,
        imageUrl: true,
        theater: {
          select: {
            name: true,
            slug: true,
            website: true,
            eventSources: true,
            city: true,
            categories: true,
          },
        },
      },
      orderBy: [{ startsAt: 'asc' }],
      take: 200,
    }),
    getPublishedOrganizerEvents({ startsAtGte: now, take: 200 }),
  ]);

  return [...shows.map(scrapedShowToListedShow), ...organizerEvents].sort(sortListedShows).slice(0, 200);
}

export const getUpcomingShows = cachedListing('upcoming-shows', loadUpcomingShows, {
  revalidate: NOW_REVALIDATE_SECONDS,
});

/** Far above what the catalogue holds; a bound, not a page size. */
const ALL_UPCOMING_LIMIT = 3000;

// The whole upcoming catalogue, not its nearest 200. The place pages group by
// venue, and a venue's page has to hold everything that venue has coming —
// cut to the nearest 200, a theatre whose season opens next month would have
// no page at all.
//
// Runs already under way are part of it: an exhibition open until March is what
// its venue has on, whatever day it opened.
async function loadAllUpcomingShows() {
  const now = new Date();

  const [shows, organizerEvents] = await Promise.all([
    prisma.show.findMany({
      where: currentShowWhere(now),
      select: {
        id: true,
        title: true,
        description: true,
        startsAt: true,
        endsAt: true,
        venue: true,
        category: true,
        categories: true,
        priceText: true,
        priceCents: true,
        currency: true,
        sourceUrl: true,
        imageUrl: true,
        theater: {
          select: {
            name: true,
            slug: true,
            website: true,
            eventSources: true,
            city: true,
            categories: true,
          },
        },
      },
      orderBy: [{ startsAt: 'asc' }],
      take: ALL_UPCOMING_LIMIT,
    }),
    getPublishedOrganizerEvents({ startsAtGte: now, take: 200 }),
  ]);

  return [...shows.map(scrapedShowToListedShow), ...organizerEvents].sort(byNextDate(now));
}

// The host keeps entries from one deploy to the next, so the key says which
// shape is inside: rows stored under the first one carry no `sourceGenre`, and
// under the second no `english`. The other listings kept for a day are numbered
// for the same reason; the hourly ones catch up by themselves.
export const getAllUpcomingShows = cachedListing('all-upcoming-shows-3', loadAllUpcomingShows);

export { isEventCategory };

// "Otros" is not a slug a row carries — it is where a listing that declares no
// category the taxonomy knows is filed (see `inEventCategory`). Narrowing the
// query by it would drop exactly those rows, so the whole window is read and
// the rule below picks them out, the way `cine` is already handled. "English"
// is no row's slug either: it is read off the listing when it is loaded.
const NOT_STORED: readonly EventCategory[] = ['cine', 'otros', ENGLISH_CATEGORY];

function categoryWhere(category?: EventCategory) {
  return category && !NOT_STORED.includes(category) ? { categories: { has: category } } : {};
}

function filterListedShows<T extends ListedShow>(shows: T[], category?: EventCategory): T[] {
  return category ? shows.filter((show) => inEventCategory(show.categories, category)) : shows;
}

async function loadCalendarShows(category?: EventCategory) {
  const now = new Date();
  const horizon = addDays(now, CALENDAR_LOOKAHEAD_DAYS);

  const [shows, organizerEvents] = await Promise.all([
    prisma.show.findMany({
      where: { ...showsInRangeWhere(now, horizon), ...categoryWhere(category) },
      select: {
        id: true,
        title: true,
        description: true,
        startsAt: true,
        endsAt: true,
        venue: true,
        category: true,
        categories: true,
        priceText: true,
        priceCents: true,
        currency: true,
        sourceUrl: true,
        imageUrl: true,
        theater: {
          select: {
            name: true,
            slug: true,
            website: true,
            // Tells a ticketing platform apart from a venue that runs its own
            // programme — see lib/event-organizer.ts.
            categories: true,
          },
        },
      },
      orderBy: [{ startsAt: 'asc' }, { title: 'asc' }],
      take: 300,
    }),
    getPublishedOrganizerEvents({ startsAtGte: now, startsAtLt: horizon, category, take: 300 }),
  ]);

  return filterListedShows([...shows.map(scrapedShowToListedShow), ...organizerEvents].sort(sortListedShows), category).slice(0, 300);
}

export const getCalendarShows = cachedListing('calendar-shows', loadCalendarShows, {
  revalidate: NOW_REVALIDATE_SECONDS,
});

export type CalendarShow = ListedShow;

async function loadWeekendShows(category?: EventCategory) {
  const now = new Date();
  const weekend = weekendDateRange();
  // Mid-weekend the window starts at "now" so finished shows drop off, but the
  // weekend's own start is what a run has to reach to count as running.
  const from = weekend.start > now ? weekend.start : now;

  const [shows, organizerEvents] = await Promise.all([
    prisma.show.findMany({
      where: {
        ...showsInRangeWhere(weekend.start > now ? weekend.start : now, weekend.endExclusive),
        ...categoryWhere(category),
      },
      select: {
        id: true,
        title: true,
        description: true,
        startsAt: true,
        endsAt: true,
        venue: true,
        category: true,
        categories: true,
        priceText: true,
        priceCents: true,
        currency: true,
        sourceUrl: true,
        imageUrl: true,
        theater: {
          select: {
            name: true,
            slug: true,
            website: true,
            // Tells a ticketing platform apart from a venue that runs its own
            // programme — see lib/event-organizer.ts.
            categories: true,
          },
        },
      },
      orderBy: [{ startsAt: 'asc' }, { title: 'asc' }],
      take: 120,
    }),
    getPublishedOrganizerEvents({
      startsAtGte: from,
      startsAtLt: weekend.endExclusive,
      category,
      take: 120,
    }),
  ]);

  return filterListedShows([...shows.map(scrapedShowToListedShow), ...organizerEvents].sort(sortListedShows), category).slice(0, 120);
}

export const getWeekendShows = cachedListing('weekend-shows', loadWeekendShows, {
  revalidate: NOW_REVALIDATE_SECONDS,
});

export type WeekendShow = ListedShow;

async function loadShowsForDate(dateKey: string, category?: EventCategory) {
  const range = dateKeyRange(dateKey);

  const [shows, organizerEvents] = await Promise.all([
    prisma.show.findMany({
      where: { ...showsInRangeWhere(range.start, range.endExclusive), ...categoryWhere(category) },
      select: {
        id: true,
        title: true,
        description: true,
        startsAt: true,
        // Only used to tell a one-off from a run that spans this day.
        endsAt: true,
        venue: true,
        category: true,
        categories: true,
        priceText: true,
        priceCents: true,
        currency: true,
        sourceUrl: true,
        imageUrl: true,
        theater: {
          select: {
            name: true,
            slug: true,
            website: true,
            // Tells a ticketing platform apart from a venue that runs its own
            // programme — see lib/event-organizer.ts.
            categories: true,
          },
        },
      },
      orderBy: [{ startsAt: 'asc' }, { title: 'asc' }],
      take: 160,
    }),
    getPublishedOrganizerEvents({
      startsAtGte: range.start,
      startsAtLt: range.endExclusive,
      category,
      take: 160,
    }),
  ]);

  const rankById = new Map(shows.map((show) => [show.id, dayMosaicRank(show, range)]));
  const listed = [...shows.map(scrapedShowToListedShow), ...organizerEvents];

  return filterListedShows(
    listed.sort((a, b) => {
      // Organizer events are queried by a start time inside this day, so they
      // are particular to it by construction — rank them with the one-offs.
      const rank =
        (rankById.get(a.id) ?? DAY_MOSAIC_RANK.onlyToday) -
        (rankById.get(b.id) ?? DAY_MOSAIC_RANK.onlyToday);
      return rank !== 0 ? rank : sortListedShows(a, b);
    }),
    category
  ).slice(0, 160);
}

export const getShowsForDate = cachedListing('shows-for-date-2', loadShowsForDate);

export type DateShow = ListedShow;

// New Year's Eve: the evening of the 31st and the small hours of the 1st, which
// the calendar keeps on two pages. What belongs to the night, and which of two
// rows about one event is shown, is decided in lib/new-year.ts.
async function loadNewYearShows(eveKey: string): Promise<ListedShow[]> {
  const eve = santiagoMidnight(eveKey);
  const night = newYearNight(eve);

  const [shows, organizerEvents] = await Promise.all([
    prisma.show.findMany({
      where: { ...listableShowWhere(), startsAt: { gte: eve, lt: night.end } },
      select: {
        id: true,
        title: true,
        description: true,
        startsAt: true,
        endsAt: true,
        venue: true,
        category: true,
        categories: true,
        priceText: true,
        priceCents: true,
        currency: true,
        sourceUrl: true,
        imageUrl: true,
        theater: {
          select: {
            name: true,
            slug: true,
            website: true,
            // Tells a ticketing platform apart from a venue that runs its own
            // programme — see lib/event-organizer.ts.
            categories: true,
          },
        },
      },
      // The row its source confirmed last comes first: of two about the same
      // event, that is the one whose link still opens.
      orderBy: [{ lastSeenAt: 'desc' }, { title: 'asc' }],
      take: 300,
    }),
    getPublishedOrganizerEvents({ startsAtGte: eve, startsAtLt: night.end, take: 100 }),
  ]);

  return distinctNewYearEvents(
    [...organizerEvents, ...shows.map(scrapedShowToListedShow)].filter(
      (show) => hasDirectLink(show) && isNewYearEvent(show, night)
    )
  ).sort(sortListedShows);
}

export const getNewYearShows = cachedListing('new-year-shows', loadNewYearShows, {
  revalidate: NOW_REVALIDATE_SECONDS,
});

// --- Search -----------------------------------------------------------------

export type ShowSearchParams = {
  query?: string;
  city?: string;
  /** A taxonomy slug; legacy slugs are translated by `toEventCategory`. */
  category?: EventCategory;
  /** Santiago day key (YYYY-MM-DD): nothing earlier than that day. */
  date?: string;
  /** `weekend` narrows to the coming Saturday–Sunday. */
  period?: string;
};

export const SEARCH_RESULT_LIMIT = 200;

/**
 * One search over everything the site lists — the scraped aggregator and the
 * native DondeGO events together.
 *
 * Searching only the Event table is what made keyword search come back empty:
 * that table holds a handful of organizer events, while the catalogue a
 * visitor actually browses is almost entirely scraped Shows. Which rows carry
 * the words is decided in SQL (see data/searchSql.ts, which folds accents);
 * everything else about a listing stays in the same filters the other listing
 * queries use, so results and listings can never disagree.
 */
async function loadListedShows(params: ShowSearchParams): Promise<ListedShow[]> {
  const now = new Date();
  const terms = searchTerms(params.query);
  const city = params.city?.trim();

  // The window a result has to fall in: the coming weekend, a chosen day
  // onwards, or simply everything still to come.
  let startsAtGte = now;
  let startsAtLt: Date | undefined;
  if (params.period === 'weekend') {
    const weekend = weekendDateRange();
    startsAtGte = weekend.start > now ? weekend.start : now;
    startsAtLt = weekend.endExclusive;
  }
  const dateFiltered = isDateKey(params.date);
  if (dateFiltered) {
    const dayStart = dateKeyRange(params.date!).start;
    // A day already past is not a filter anyone means, and applying it would
    // only empty the page.
    if (dayStart > startsAtGte) {
      startsAtGte = dayStart;
      startsAtLt = undefined;
    }
  }
  const windowed = params.period === 'weekend' || dateFiltered;

  // No terms means no text filter at all — the page is then a plain listing,
  // which is what an empty search box should give you.
  const [showIds, eventIds] = terms.length
    ? await Promise.all([searchShowIds(terms), searchEventIds(terms)])
    : [undefined, undefined];

  const showWhere: Prisma.ShowWhereInput = {
    ...(windowed ? showsInRangeWhere(startsAtGte, startsAtLt) : upcomingShowWhere(now)),
    ...(showIds ? { id: { in: showIds } } : {}),
    ...categoryWhere(params.category),
    // A Show has no city of its own; the venue it was scraped from carries it.
    ...(city ? { theater: { city: { contains: city, mode: 'insensitive' } } } : {}),
  };

  const [shows, organizerEvents] = await Promise.all([
    prisma.show.findMany({
      where: showWhere,
      select: {
        id: true,
        title: true,
        description: true,
        startsAt: true,
        endsAt: true,
        venue: true,
        category: true,
        categories: true,
        priceText: true,
        priceCents: true,
        currency: true,
        sourceUrl: true,
        imageUrl: true,
        theater: {
          select: {
            name: true,
            slug: true,
            website: true,
            // Tells a ticketing platform apart from a venue that runs its own
            // programme — see lib/event-organizer.ts.
            categories: true,
          },
        },
      },
      orderBy: [{ startsAt: 'asc' }, { title: 'asc' }],
      take: SEARCH_RESULT_LIMIT,
    }),
    getPublishedOrganizerEvents({
      startsAtGte,
      startsAtLt,
      category: params.category,
      take: SEARCH_RESULT_LIMIT,
      ids: eventIds,
      city,
    }),
  ]);

  return filterListedShows(
    [...shows.map(scrapedShowToListedShow), ...organizerEvents].sort(sortListedShows),
    params.category
  ).slice(0, SEARCH_RESULT_LIMIT);
}

// Only the browse half of the search is shared between visitors. `date`,
// `period` and `category` are validated against fixed vocabularies before they
// reach here, so they can only produce a handful of cache entries.
const cachedBrowse = cachedListing('listed-shows-browse-2', loadListedShows);

/**
 * One search over everything the site lists — see `loadListedShows`.
 *
 * `/events` is where the category chips and the header's search form both land,
 * so it is one of the busiest pages on the site, and every other listing loader
 * in this file is cached. This one was not: each view spent two queries, or
 * four with a search term, on a catalogue a daily cron rewrites.
 *
 * Browsing is cached; searching is not. `query` and `city` are typed by the
 * visitor and unbounded, and caching those would let anyone fill the data cache
 * with an entry per typo. They keep going straight to the database, which is
 * what the raw-SQL half was written for anyway.
 */
export async function searchListedShows(params: ShowSearchParams): Promise<ListedShow[]> {
  if (params.query?.trim() || params.city?.trim()) return loadListedShows(params);
  // Rebuilt rather than forwarded so the cache key is exactly these three
  // fields: an undefined `query` and a whitespace-only one must not be two
  // different entries for the same page.
  return cachedBrowse({
    category: params.category,
    date: params.date,
    period: params.period,
  });
}

/** A scraped listing with the fields its own page prints, or null when there
 *  is nothing to show: no such row, or no link back to the source. */
export type ShowDetail = ListedShow & {
  description: string | null;
  endsAt: Date | null;
  city: string | null;
  /**
   * Whether the source still offers it. Not decided here: a show the source
   * dropped after it happened is a finished event with a page worth keeping,
   * one dropped beforehand is simply gone — and telling those apart takes the
   * current time, which a cached loader must not bake in.
   */
  isActive: boolean;
  theaterId: string;
};

async function loadShowDetail(id: string): Promise<ShowDetail | null> {
  const show = await prisma.show.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      description: true,
      startsAt: true,
      endsAt: true,
      venue: true,
      category: true,
      categories: true,
      priceText: true,
      priceCents: true,
      currency: true,
      sourceUrl: true,
      imageUrl: true,
      isActive: true,
      theaterId: true,
      theater: {
        select: { name: true, slug: true, website: true, city: true, categories: true },
      },
    },
  });

  // The page exists to hand the reader on to the source, so a listing that no
  // source can be reached from has nothing to be a page about.
  if (!show || !hasDirectLink(show)) return null;

  return {
    ...scrapedShowToListedShow(show),
    description: show.description,
    endsAt: show.endsAt,
    city: show.theater.city,
    isActive: show.isActive,
    theaterId: show.theaterId,
  };
}

export const getShowDetail = cachedListing('show-detail', loadShowDetail);

/** How many "what's next here" links a finished show's page offers. */
const UPCOMING_AT_THEATER_LIMIT = 6;

// What the same venue has coming up, for the page of a show that is over: the
// reader arrived for something they can no longer attend, and the nearest
// thing to it is whatever that house is putting on next.
async function loadUpcomingAtTheater(theaterId: string) {
  const now = new Date();
  const rows = await prisma.show.findMany({
    // Dated shows only: an entry with no start time has nothing to print next
    // to its title here.
    where: { theaterId, ...listableShowWhere(), startsAt: { gte: now } },
    select: { id: true, title: true, startsAt: true, sourceUrl: true },
    orderBy: [{ startsAt: 'asc' }],
    // Over-fetched because the direct-link rule is URL-aware and runs in
    // memory; a row that fails it has no page to link to.
    take: UPCOMING_AT_THEATER_LIMIT * 2,
  });

  return rows
    .filter(hasDirectLink)
    .slice(0, UPCOMING_AT_THEATER_LIMIT)
    .map(({ id, title, startsAt }) => ({ id, title, startsAt }));
}

export const getUpcomingAtTheater = cachedListing('upcoming-at-theater', loadUpcomingAtTheater);

// Theater-first view for the /teatros page: every active theater, each with its
// own upcoming shows (date-sorted). Theaters with no shows yet are still
// returned so the page can list them with a "coming soon" placeholder.
async function loadTheatersWithShows() {
  const now = new Date();

  return prisma.theater.findMany({
    where: { isActive: true },
    select: {
      id: true,
      name: true,
      slug: true,
      website: true,
      eventSources: true,
      city: true,
      categories: true,
      shows: {
        where: upcomingShowWhere(now),
        select: {
          id: true,
          title: true,
          startsAt: true,
          venue: true,
          category: true,
          categories: true,
          priceText: true,
          priceCents: true,
          currency: true,
          sourceUrl: true,
          imageUrl: true,
        },
        orderBy: [{ startsAt: 'asc' }],
        take: 50,
      },
    },
    orderBy: [{ name: 'asc' }],
  });
}

export const getTheatersWithShows = cachedListing('theaters-with-shows', loadTheatersWithShows);
