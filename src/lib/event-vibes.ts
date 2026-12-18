import { minorUnitsToAmount, sourcePriceIsFree } from '@/lib/money';
import type { EventCategory } from '@/lib/taxonomy';

// A second way into the catalogue, next to the event taxonomy.
//
// src/lib/taxonomy.ts answers "what kind of event is this?" — a slug stored on
// the row, decided once by the scraper. The collections here answer the
// question a reader actually arrives with: "what could I do that is free, with
// the kids, or worth calling a date?" They are not stored anywhere. Each is a
// rule read over the listing itself, so an event joins every collection it fits
// — a play is under both "Cita perfecta" and "Menos de $10.000" — and leaves
// them again as its price or its billing changes.
//
// Nothing here reads the database. The rules run over a listing that was
// already loaded (and cached for every visitor — see lib/data/cache.ts), which
// is what keeps a six-collection menu free of six queries.

export const EVENT_VIBES = [
  'gratis',
  'menos-de-10000',
  'cita-perfecta',
  'gastronomia',
  'intelectual',
  'con-ninos',
] as const;

export type EventVibe = (typeof EVENT_VIBES)[number];

export const EVENT_VIBE_EMOJI: Record<EventVibe, string> = {
  gratis: '🆓',
  'menos-de-10000': '💸',
  'cita-perfecta': '💞',
  gastronomia: '🍽️',
  intelectual: '🧠',
  'con-ninos': '🧒',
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

// What each themed collection is made of, in taxonomy slugs. An event belongs
// to a collection when it holds any one of them — which is how a single
// listing ends up under both "Cita perfecta" and "Gastronomía".
const VIBE_CATEGORIES: Record<
  'cita-perfecta' | 'gastronomia' | 'intelectual' | 'con-ninos',
  EventCategory[]
> = {
  'cita-perfecta': ['obra-de-teatro', 'concierto', 'cine', 'gastronomia', 'exposicion', 'comedia'],
  gastronomia: ['gastronomia'],
  // An evening that leaves the reader with something to think about: what is
  // said from a stage, taught in a room, or hung on a wall.
  intelectual: ['charla', 'curso-taller', 'exposicion', 'tecnologia'],
  'con-ninos': ['familia'],
};

// "With kids" is the one collection a category alone answers badly: `familia`
// is assigned from how a listing words itself, and a puppet show or a winter
// holiday workshop often never says so. This reads the title instead.
const KIDS_RE =
  /\bni[ñn][oa]s?\b|infantil|familiar|\bt[íi]teres?\b|marionetas?|cuentacuentos|\bkids?\b|preescolar|vacaciones\s+de\s+invierno/i;

// The table has the same trouble: a tasting or a food fair is often filed under
// whatever the venue mostly does and never reaches the `gastronomia` slug.
const FOOD_RE =
  /gastron[óo]mic|culinari|\bcocina\b|\bchef\b|degustaci[óo]n|maridaje|\bvinos?\b|cerveza|cervecer|\bbrunch\b|\bfood\b|restaurant/i;

function isFreeShow(show: Pick<VibeShow, 'isFree' | 'priceCents' | 'priceText'>): boolean {
  if (show.isFree) return true;
  if (show.priceCents != null && show.priceCents <= 0) return true;
  return sourcePriceIsFree(show.priceText);
}

/**
 * Under $10.000, free included. The pieces of a listing the rule reads are
 * named one by one so the landing of the same name (/menos-de-10000) can ask
 * it of rows that are not a whole `VibeShow`.
 */
export function isCheapShow(
  show: Pick<VibeShow, 'isFree' | 'priceCents' | 'priceText' | 'currency'>
): boolean {
  if (isFreeShow(show)) return true;
  // Only CLP, and only a price we actually parsed: a "desde $8.000" that never
  // became a number is not a promise this collection can keep.
  if (show.currency.toUpperCase() !== 'CLP') return false;
  if (show.priceCents == null || show.priceCents <= 0) return false;
  return minorUnitsToAmount(show.priceCents, show.currency) < CHEAP_CLP;
}

function hasAnyCategory(show: VibeShow, categories: readonly string[]): boolean {
  return show.categories.some((category) => categories.includes(category));
}

/** One rule per collection. */
const VIBE_RULES: Record<EventVibe, (show: VibeShow) => boolean> = {
  gratis: (show) => isFreeShow(show),
  'menos-de-10000': (show) => isCheapShow(show),

  'cita-perfecta': (show) => hasAnyCategory(show, VIBE_CATEGORIES['cita-perfecta']),
  gastronomia: (show) =>
    hasAnyCategory(show, VIBE_CATEGORIES.gastronomia) || FOOD_RE.test(show.title),
  intelectual: (show) => hasAnyCategory(show, VIBE_CATEGORIES.intelectual),
  'con-ninos': (show) =>
    hasAnyCategory(show, VIBE_CATEGORIES['con-ninos']) || KIDS_RE.test(show.title),
};

export function showMatchesVibe(show: VibeShow, vibe: EventVibe): boolean {
  return VIBE_RULES[vibe](show);
}

/** Every collection this event belongs to, in menu order. */
export function showVibes(show: VibeShow): EventVibe[] {
  return EVENT_VIBES.filter((vibe) => VIBE_RULES[vibe](show));
}

export function filterShowsByVibe<T extends VibeShow>(shows: T[], vibe: EventVibe): T[] {
  return shows.filter((show) => VIBE_RULES[vibe](show));
}

export type VibeCount = { vibe: EventVibe; count: number };

/**
 * How many events each collection holds, in the order the menu lists them —
 * curated order, not by size. Empty collections are dropped, the way the
 * category strip drops its own.
 */
export function countVibes(shows: VibeShow[]): VibeCount[] {
  const counts = new Map<EventVibe, number>();
  for (const show of shows) {
    for (const vibe of showVibes(show)) {
      counts.set(vibe, (counts.get(vibe) ?? 0) + 1);
    }
  }
  return EVENT_VIBES.filter((vibe) => (counts.get(vibe) ?? 0) > 0).map((vibe) => ({
    vibe,
    count: counts.get(vibe)!,
  }));
}
