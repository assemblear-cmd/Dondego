import { comunaBySlug } from '@/lib/comunas';
import type { EventCategory } from '@/lib/taxonomy';
import { addDaysToKey, weekendWindow } from '@/lib/weekend';

// The pages people actually search for.
//
// Nobody types "calendario de eventos". They type "panoramas hoy santiago",
// "panoramas gratis fin de semana", "conciertos santiago" — a kind of outing,
// a moment, or both. Until now the site answered those only as filters on
// other pages (`?category=`), which a search engine does not treat as a page
// of its own. Each one is an address here:
//
//   /hoy  /manana  /esta-semana            when
//   /gratis                                what it costs
//   /conciertos  /teatro  /ninos  …        what kind
//   /gratis/hoy  /conciertos/fin-de-semana both
//
// This file is only the vocabulary: which addresses exist, what each one
// filters by, and how its dates are written. It reads no database, so the
// sitemap and the tests can use it freely.

export const LANDING_PERIODS = ['hoy', 'manana', 'fin-de-semana', 'esta-semana'] as const;
export type LandingPeriod = (typeof LANDING_PERIODS)[number];

/** The price filter's address. */
export const FREE_LANDING = 'gratis';

/**
 * Category addresses, in the words a reader would search with rather than the
 * taxonomy's own slugs ("teatro", not "obra-de-teatro"). Only the kinds people
 * look for by name get one; the rest of the taxonomy stays a filter.
 */
export const CATEGORY_LANDINGS: readonly { slug: string; category: EventCategory }[] = [
  { slug: 'conciertos', category: 'concierto' },
  { slug: 'teatro', category: 'obra-de-teatro' },
  { slug: 'stand-up', category: 'comedia' },
  { slug: 'exposiciones', category: 'exposicion' },
  { slug: 'festivales', category: 'festival' },
  { slug: 'fiestas', category: 'fiesta-y-vida-nocturna' },
  { slug: 'ninos', category: 'familia' },
  { slug: 'cine', category: 'cine' },
  { slug: 'gastronomia', category: 'gastronomia' },
  { slug: 'talleres', category: 'curso-taller' },
  { slug: 'charlas', category: 'charla' },
  { slug: 'deportes', category: 'deportes' },
  // Last, because a listing's trail leads through the first of these it is in,
  // and a film in English belongs under the films. In English itself, since
  // that is the language its readers search in.
  { slug: 'english', category: 'english' },
];

/**
 * The other price filter: an evening for less than $10.000. The number is in
 * the address because it is in the search ("panoramas por menos de 10 mil").
 * The rule itself is `isCheapShow` in src/lib/event-vibes.ts, the one the
 * homepage collection of the same name already uses.
 */
export const CHEAP_LANDING = 'menos-de-10000';

/** The landing for a category of the taxonomy, or null when it has none. */
export function categoryLandingPath(category: EventCategory): string | null {
  const match = CATEGORY_LANDINGS.find((entry) => entry.category === category);
  return match ? `/${match.slug}` : null;
}

export type Landing = {
  /**
   * The first path segment when it is a filter: `gratis`, `menos-de-10000`, a
   * category slug or a comuna slug.
   */
  filter?: string;
  free: boolean;
  /** Under $10.000, free included. */
  cheap?: boolean;
  category?: EventCategory;
  /** A comuna's slug (src/lib/comunas.ts): /providencia, /nunoa/hoy. */
  comuna?: string;
  period?: LandingPeriod;
};

function isPeriod(value: string | undefined): value is LandingPeriod {
  return (LANDING_PERIODS as readonly string[]).includes(value ?? '');
}

function filterLanding(slug: string): Landing | null {
  if (slug === FREE_LANDING) return { filter: slug, free: true };
  if (slug === CHEAP_LANDING) return { filter: slug, free: false, cheap: true };
  const match = CATEGORY_LANDINGS.find((entry) => entry.slug === slug);
  if (match) return { filter: slug, free: false, category: match.category };
  return comunaBySlug(slug) ? { filter: slug, free: false, comuna: slug } : null;
}

/**
 * The landing a path names, or null when it names none.
 *
 * One segment is a moment or a filter; two are a filter and then a moment, in
 * that order only, so each combination has exactly one address. The weekend on
 * its own is not resolved here: /fin-de-semana is a page that already exists.
 */
export function resolveLanding(first: string, second?: string): Landing | null {
  if (second === undefined) {
    if (isPeriod(first)) return first === 'fin-de-semana' ? null : { free: false, period: first };
    return filterLanding(first);
  }
  const landing = filterLanding(first);
  return landing && isPeriod(second) ? { ...landing, period: second } : null;
}

/** The address of a landing; with neither part, the full calendar. */
export function landingPath(landing: Pick<Landing, 'filter' | 'period'>): string {
  if (landing.filter && landing.period) return `/${landing.filter}/${landing.period}`;
  if (landing.filter) return `/${landing.filter}`;
  if (landing.period) return `/${landing.period}`;
  return '/calendario';
}

/** First and last day (both included) a period covers, as Santiago day keys. */
export function landingWindow(
  period: LandingPeriod,
  todayKey: string
): { start: string; end: string } {
  switch (period) {
    case 'hoy':
      return { start: todayKey, end: todayKey };
    case 'manana': {
      const tomorrow = addDaysToKey(todayKey, 1);
      return { start: tomorrow, end: tomorrow };
    }
    case 'fin-de-semana':
      return weekendWindow(todayKey);
    case 'esta-semana':
      // Seven days from today rather than "until Sunday": on a Saturday the
      // calendar week has a day left in it, and that is not what anyone
      // asking about "this week" wants to be shown.
      return { start: todayKey, end: addDaysToKey(todayKey, 6) };
  }
}

/** Every day key from `start` to `end`, both included. */
export function windowDayKeys(window: { start: string; end: string }): string[] {
  const keys: string[] = [];
  // Bounded: a malformed window must not spin here.
  for (let key = window.start; key <= window.end && keys.length < 31; key = addDaysToKey(key, 1)) {
    keys.push(key);
  }
  return keys;
}

const LOCALE_TAGS: Record<string, string> = { es: 'es-CL', en: 'en-US' };

/**
 * A day or a span of days as a reader would write it: "17 de diciembre",
 * "19 al 21 de diciembre", "30 de diciembre al 2 de enero". The date is in the
 * heading because it is in the search — "panoramas fin de semana 19, 20 y 21
 * de diciembre" is what people type — and because it tells a reader at a
 * glance that the page is this week's and not last month's.
 */
export function dateRangeLabel(start: string, end: string, locale: string): string {
  const tag = LOCALE_TAGS[locale] ?? LOCALE_TAGS.es;
  const at = (key: string) => new Date(`${key}T12:00:00Z`);
  const full = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const day = new Intl.DateTimeFormat(tag, { day: 'numeric', timeZone: 'UTC' });
  const english = tag.startsWith('en');

  if (start === end) return full.format(at(start));
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  if (english) {
    return sameMonth
      ? `${full.format(at(start))}–${day.format(at(end))}`
      : `${full.format(at(start))} – ${full.format(at(end))}`;
  }
  // Two days running are "19 y 20", not "19 al 20" — a weekend is a pair, not
  // a span.
  const joiner = addDaysToKey(start, 1) === end ? 'y' : 'al';
  return sameMonth
    ? `${day.format(at(start))} ${joiner} ${full.format(at(end))}`
    : `${full.format(at(start))} ${joiner} ${full.format(at(end))}`;
}

/**
 * The landings worth handing to a crawler outright: every moment, every
 * filter, and the free listing at each moment. The category-at-a-moment pages
 * are left to be found by the links between them — on a quiet Tuesday many of
 * those are empty, and an empty page marks itself noindex.
 *
 * The comunas are not here. Which of them has anything on is a question for
 * the catalogue, and this file reads no database: the sitemap adds the ones
 * that do (see `comunas` in src/lib/seo.ts).
 */
export function sitemapLandingPaths(): string[] {
  const periods = LANDING_PERIODS.filter((period) => period !== 'fin-de-semana');
  return [
    ...periods.map((period) => landingPath({ period })),
    ...[FREE_LANDING, CHEAP_LANDING].flatMap((filter) => [
      landingPath({ filter }),
      ...LANDING_PERIODS.map((period) => landingPath({ filter, period })),
    ]),
    ...CATEGORY_LANDINGS.map(({ slug }) => landingPath({ filter: slug })),
  ];
}
