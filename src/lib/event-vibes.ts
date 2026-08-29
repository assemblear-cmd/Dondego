import type { UserPreferences } from '@/lib/personalization';
import { minorUnitsToAmount, sourcePriceIsFree } from '@/lib/money';
import type { EventCategory } from '@/lib/taxonomy';
import { dateKeyRange, santiagoDateKey, santiagoHour, weekendWindow } from '@/lib/weekend';

// A second way into the catalogue, next to the event taxonomy.
//
// src/lib/taxonomy.ts answers "what kind of event is this?" — a slug stored on
// the row, decided once by the scraper. The collections here answer the
// question a reader actually arrives with: "what can I do tonight, for free,
// with the kids?" They are not stored anywhere. Each is a rule read over the
// listing itself, so an event joins every collection it fits — a play is under
// both "Para una cita" and "Este finde" — and leaves them again as the date,
// the price or the week moves on.
//
// Nothing here reads the database. The rules run over a listing that was
// already loaded (and cached for every visitor — see lib/data/cache.ts), which
// is what keeps a thirteen-collection menu free of thirteen queries.

export const EVENT_VIBES = [
  'para-ti',
  'hoy',
  'esta-noche',
  'este-finde',
  'cerca-de-ti',
  'gratis',
  'menos-de-10000',
  'con-amigos',
  'para-una-cita',
  'con-ninos',
  'algo-diferente',
  'ultima-oportunidad',
  'popular-esta-semana',
] as const;

export type EventVibe = (typeof EVENT_VIBES)[number];

export const EVENT_VIBE_EMOJI: Record<EventVibe, string> = {
  'para-ti': '✨',
  hoy: '📅',
  'esta-noche': '🌙',
  'este-finde': '🎊',
  'cerca-de-ti': '📍',
  gratis: '🆓',
  'menos-de-10000': '💸',
  'con-amigos': '🍻',
  'para-una-cita': '💞',
  'con-ninos': '🧒',
  'algo-diferente': '🎲',
  'ultima-oportunidad': '⏳',
  'popular-esta-semana': '🔥',
};

export function isEventVibe(value: unknown): value is EventVibe {
  return typeof value === 'string' && (EVENT_VIBES as readonly string[]).includes(value);
}

/**
 * The shape a collection rule reads. Deliberately structural rather than
 * `ListedShow`: it keeps this module out of the data layer's import graph (and
 * therefore out of Prisma's), so the rules can be unit-tested on plain objects.
 */
export type VibeShow = {
  id: string;
  title: string;
  startsAt: Date | null;
  endsAt?: Date | null;
  categories: string[];
  priceCents: number | null;
  priceText: string | null;
  currency: string;
  isFree?: boolean;
  imageUrl: string | null;
  venue: string | null;
  theater: {
    name: string;
    slug?: string | null;
    city?: string;
    categories?: string[];
  };
};

/** Below this, in pesos, an evening counts as cheap. */
const CHEAP_CLP = 10_000;
/** From this hour in Santiago on, an event is part of the evening. */
const NIGHT_FROM_HOUR = 18;
/** How far ahead "popular this week" looks. */
const POPULAR_DAYS = 7;
/** How many of the listing's best-ranked events that collection holds. */
const POPULAR_LIMIT = 40;
/** …and how many the anonymous "for you" shortlist holds. */
const FOR_YOU_LIMIT = 40;
/** A run about to close, or a final date about to arrive, within this many days. */
const LAST_CHANCE_DAYS = 3;
/** How many of the busiest categories count as "the usual thing"… */
const COMMON_CATEGORY_COUNT = 4;
/** …and how much of the listing one of them has to hold to be usual at all. */
const COMMON_CATEGORY_SHARE = 0.15;

const DAY_MS = 24 * 60 * 60 * 1000;

// Chile is one country and the ticketing platforms list all of it, so a
// Santiago reader gets Lollapalooza Viña and a Concepción stand-up night in the
// same strip. A named city in the title or the venue line is how those listings
// give themselves away — there is no venue geocoding to ask instead.
const OTHER_CITY_RE =
  /vi[ñn]a\s+del\s+mar|valpara[íi]so|concepci[óo]n|antofagasta|la\s+serena|coquimbo|temuco|puerto\s+montt|puerto\s+varas|iquique|arica|rancagua|talca|chill[áa]n|osorno|valdivia|punta\s+arenas|calama|copiap[óo]|curic[óo]|los\s+[áa]ngeles|puc[óo]n|talcahuano|quilpu[ée]|san\s+antonio/i;

// What each themed collection is made of, in taxonomy slugs. An event belongs
// to a collection when it holds any one of them — which is how a single
// listing ends up under both "Con amigos" and "Para una cita".
const VIBE_CATEGORIES: Partial<Record<EventVibe, EventCategory[]>> = {
  'con-amigos': [
    'fiesta-y-vida-nocturna',
    'comedia',
    'concierto',
    'festival',
    'deportes',
    'networking',
    'gastronomia',
    'evento-interactivo',
  ],
  'para-una-cita': ['obra-de-teatro', 'concierto', 'cine', 'gastronomia', 'exposicion', 'comedia'],
  'con-ninos': ['familia'],
};

// "With kids" is the one collection a category alone answers badly: `familia`
// is assigned from how a listing words itself, and a puppet show or a winter
// holiday workshop often never says so. This reads the title instead.
const KIDS_RE =
  /\bni[ñn][oa]s?\b|infantil|familiar|\bt[íi]teres?\b|marionetas?|cuentacuentos|\bkids?\b|preescolar|vacaciones\s+de\s+invierno/i;

/**
 * Everything a collection rule needs beyond the event itself: the clock, and
 * the few facts that only exist relative to the whole listing (what is common,
 * what ranks top, who the reader is).
 *
 * Built once per render by `buildVibeContext`, so a menu that shows thirteen
 * counts sorts and scores the listing once, not thirteen times.
 */
export type VibeContext = {
  now: Date;
  today: { start: Date; endExclusive: Date };
  weekend: { start: Date; endExclusive: Date };
  /** The reader's saved picks, when there is a reader with any. */
  preferences: UserPreferences | null;
  /** The busiest categories in this listing — what "different" is different from. */
  commonCategories: Set<string>;
  /** Ids ranked into "Popular esta semana"; see `popularityScore`. */
  popularIds: Set<string>;
  /** Ids of the anonymous "Para ti" shortlist, used when there are no picks. */
  forYouIds: Set<string>;
  /** Ids that are the last date of their run, or a run about to close. */
  lastChanceIds: Set<string>;
};

function isFreeShow(show: VibeShow): boolean {
  if (show.isFree) return true;
  if (show.priceCents != null && show.priceCents <= 0) return true;
  return sourcePriceIsFree(show.priceText);
}

function isCheapShow(show: VibeShow): boolean {
  if (isFreeShow(show)) return true;
  // Only CLP, and only a price we actually parsed: a "desde $8.000" that never
  // became a number is not a promise this collection can keep.
  if (show.currency.toUpperCase() !== 'CLP') return false;
  if (show.priceCents == null || show.priceCents <= 0) return false;
  return minorUnitsToAmount(show.priceCents, show.currency) < CHEAP_CLP;
}

/** Does the run touch [start, endExclusive)? A one-off is its own end. */
function runsWithin(show: VibeShow, start: Date, endExclusive: Date): boolean {
  const from = show.startsAt;
  if (!from) return false;
  const to = show.endsAt ?? from;
  return from < endExclusive && to >= start;
}

function hasAnyCategory(show: VibeShow, categories: readonly string[]): boolean {
  return show.categories.some((category) => categories.includes(category));
}

/**
 * How prominent an event looks in a listing that carries no attendance data of
 * any kind. There is no view counter and no ticket count for a scraped show, so
 * "popular" is read off what the catalogue does know: a real poster, a room
 * that only fills for a draw, and the kinds of night people go out for. A
 * proxy, and named as one — swap it for real numbers the day we have them.
 */
export function popularityScore(show: VibeShow): number {
  let score = 0;
  if (show.imageUrl) score += 2;

  const venueKinds = show.theater.categories ?? [];
  if (venueKinds.some((kind) => ['arena', 'estadio', 'sala-de-conciertos'].includes(kind))) {
    score += 3;
  } else if (venueKinds.some((kind) => ['teatro', 'centro-cultural', 'museo'].includes(kind))) {
    score += 2;
  }

  if (hasAnyCategory(show, ['concierto', 'festival', 'comedia', 'deportes'])) score += 1;
  // A priced ticket means a real production; a listing with no price at all is
  // more often a notice-board entry.
  if (show.priceCents != null && show.priceCents > 0) score += 1;

  return score;
}

/** The best `limit` ids of `shows`, highest score first, listing order breaking ties. */
function topScoredIds(shows: VibeShow[], limit: number): Set<string> {
  return new Set(
    shows
      .map((show, index) => ({ id: show.id, score: popularityScore(show), index }))
      .sort((a, b) => (a.score !== b.score ? b.score - a.score : a.index - b.index))
      .slice(0, limit)
      .map((entry) => entry.id)
  );
}

/** Same title at the same venue is the same run, listed date by date. */
function runKey(show: VibeShow): string {
  return `${show.title.trim().toLowerCase()}@${show.theater.slug ?? show.venue ?? ''}`;
}

/**
 * Ids about to leave the catalogue: a run whose `endsAt` falls inside the next
 * few days, and — for the listings that carry no end date — the final date of a
 * run that has several.
 */
function findLastChanceIds(shows: VibeShow[], now: Date): Set<string> {
  const deadline = new Date(now.getTime() + LAST_CHANCE_DAYS * DAY_MS);
  const ids = new Set<string>();
  const runs = new Map<string, VibeShow[]>();

  for (const show of shows) {
    if (!show.startsAt) continue;
    if (show.endsAt && show.endsAt <= deadline) ids.add(show.id);
    const key = runKey(show);
    runs.set(key, [...(runs.get(key) ?? []), show]);
  }

  for (const dates of runs.values()) {
    // A single listing is not "the last of" anything — it is simply the event.
    // Its end date, above, is the only thing that can make it a last chance.
    if (dates.length < 2) continue;
    const last = dates.reduce((latest, show) =>
      (show.startsAt?.getTime() ?? 0) > (latest.startsAt?.getTime() ?? 0) ? show : latest
    );
    if (last.startsAt && last.startsAt <= deadline) ids.add(last.id);
  }

  return ids;
}

/**
 * What this month is full of: the busiest few categories, but only those big
 * enough to be the usual thing. The share matters — ranking alone would crown
 * the top four of a four-category listing and leave "Algo diferente" empty.
 */
function findCommonCategories(shows: VibeShow[]): Set<string> {
  const counts = new Map<string, number>();
  for (const show of shows) {
    for (const category of new Set(show.categories)) {
      counts.set(category, (counts.get(category) ?? 0) + 1);
    }
  }
  const floor = shows.length * COMMON_CATEGORY_SHARE;
  return new Set(
    [...counts.entries()]
      .filter(([, count]) => count >= floor)
      .sort((a, b) => b[1] - a[1])
      .slice(0, COMMON_CATEGORY_COUNT)
      .map(([category]) => category)
  );
}

export function buildVibeContext(
  shows: VibeShow[],
  options: { now?: Date; preferences?: UserPreferences | null } = {}
): VibeContext {
  const now = options.now ?? new Date();
  const popularHorizon = new Date(now.getTime() + POPULAR_DAYS * DAY_MS);
  // Anchored on `now` rather than read off the clock again, so every rule in
  // one context answers about the same moment.
  const weekend = weekendWindow(santiagoDateKey(now));

  return {
    now,
    today: dateKeyRange(santiagoDateKey(now)),
    weekend: {
      start: dateKeyRange(weekend.start).start,
      endExclusive: dateKeyRange(weekend.end).endExclusive,
    },
    preferences: options.preferences ?? null,
    commonCategories: findCommonCategories(shows),
    popularIds: topScoredIds(
      shows.filter((show) => runsWithin(show, now, popularHorizon)),
      POPULAR_LIMIT
    ),
    // Nobody signed in, so "for you" is the best the catalogue has to offer
    // anyone: the same ranking, over the whole window rather than this week.
    forYouIds: topScoredIds(shows, FOR_YOU_LIMIT),
    lastChanceIds: findLastChanceIds(shows, now),
  };
}

/**
 * True when the reader's own picks — the categories and venues chosen during
 * onboarding — reach this event. The same match `preferenceScore` scores in
 * lib/personalization.ts, kept here as a boolean so this module stays clear of
 * the data layer.
 */
function matchesPreferences(show: VibeShow, preferences: UserPreferences): boolean {
  const slug = show.theater.slug;
  if (slug && preferences.preferredVenues.includes(slug)) return true;
  return show.categories.some((category) => preferences.preferredCategories.includes(category));
}

function hasPicks(preferences: UserPreferences | null): preferences is UserPreferences {
  return (
    !!preferences &&
    (preferences.preferredCategories.length > 0 || preferences.preferredVenues.length > 0)
  );
}

/** One rule per collection. `ctx` carries everything that is not on the event. */
const VIBE_RULES: Record<EventVibe, (show: VibeShow, ctx: VibeContext) => boolean> = {
  // A signed-in reader gets their onboarding picks; everyone else gets the
  // catalogue's own shortlist, which is what a first-time visitor means by
  // "for me".
  'para-ti': (show, ctx) =>
    hasPicks(ctx.preferences)
      ? matchesPreferences(show, ctx.preferences)
      : ctx.forYouIds.has(show.id),

  hoy: (show, ctx) => runsWithin(show, ctx.today.start, ctx.today.endExclusive),

  // Tonight is today, after six. A run that merely covers today has no evening
  // of its own to offer, so this one asks for a start time.
  'esta-noche': (show, ctx) =>
    !!show.startsAt &&
    show.startsAt >= ctx.today.start &&
    show.startsAt < ctx.today.endExclusive &&
    santiagoHour(show.startsAt) >= NIGHT_FROM_HOUR,

  'este-finde': (show, ctx) => runsWithin(show, ctx.weekend.start, ctx.weekend.endExclusive),

  // No venue in the catalogue has coordinates, so "near you" is as near as the
  // data goes: in the city we list, and not one of the other-city listings the
  // national ticketing platforms mix into it.
  'cerca-de-ti': (show) => {
    const city = show.theater.city?.trim();
    if (city && !/santiago/i.test(city)) return false;
    return !OTHER_CITY_RE.test(`${show.title} ${show.venue ?? ''} ${show.theater.name}`);
  },

  gratis: (show) => isFreeShow(show),
  'menos-de-10000': (show) => isCheapShow(show),

  'con-amigos': (show) => hasAnyCategory(show, VIBE_CATEGORIES['con-amigos']!),
  'para-una-cita': (show) => hasAnyCategory(show, VIBE_CATEGORIES['para-una-cita']!),
  'con-ninos': (show) =>
    hasAnyCategory(show, VIBE_CATEGORIES['con-ninos']!) || KIDS_RE.test(show.title),

  // Read against the listing rather than a fixed list: whatever Santiago is
  // full of this month is the usual thing, and this collection is the rest of
  // it. Anything built to be walked into counts however common it becomes.
  'algo-diferente': (show, ctx) =>
    show.categories.includes('evento-interactivo') ||
    (show.categories.length > 0 &&
      !show.categories.some((category) => ctx.commonCategories.has(category))),

  'ultima-oportunidad': (show, ctx) => ctx.lastChanceIds.has(show.id),
  'popular-esta-semana': (show, ctx) => ctx.popularIds.has(show.id),
};

export function showMatchesVibe(show: VibeShow, vibe: EventVibe, ctx: VibeContext): boolean {
  return VIBE_RULES[vibe](show, ctx);
}

/** Every collection this event belongs to, in menu order. */
export function showVibes(show: VibeShow, ctx: VibeContext): EventVibe[] {
  return EVENT_VIBES.filter((vibe) => VIBE_RULES[vibe](show, ctx));
}

export function filterShowsByVibe<T extends VibeShow>(
  shows: T[],
  vibe: EventVibe,
  ctx: VibeContext
): T[] {
  return shows.filter((show) => VIBE_RULES[vibe](show, ctx));
}

export type VibeCount = { vibe: EventVibe; count: number };

/**
 * How many events each collection holds, in the order the menu lists them —
 * curated order, not by size: "Para ti" opens the list wherever it ranks.
 * Empty collections are dropped, the way the category strip drops its own.
 */
export function countVibes(shows: VibeShow[], ctx: VibeContext): VibeCount[] {
  const counts = new Map<EventVibe, number>();
  for (const show of shows) {
    for (const vibe of showVibes(show, ctx)) {
      counts.set(vibe, (counts.get(vibe) ?? 0) + 1);
    }
  }
  return EVENT_VIBES.filter((vibe) => (counts.get(vibe) ?? 0) > 0).map((vibe) => ({
    vibe,
    count: counts.get(vibe)!,
  }));
}
