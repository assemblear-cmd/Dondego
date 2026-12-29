import type { Locale } from '@/i18n/config';
import { eventCategoryLabel, eventVibeLabel } from '@/i18n/homeNav';
import { cachedListing } from '@/lib/data/cache';
import {
  countListedShowCategories,
  rankCategoryCounts,
  type CategoryCount,
} from '@/lib/data/categoryCounts';
import { landingCount } from '@/lib/data/landingShows';
import { getAllUpcomingShows, getCalendarShows } from '@/lib/data/shows';
import { countVibes, isEventVibe, type EventVibe, type VibeCount } from '@/lib/event-vibes';
import {
  CHEAP_LANDING,
  FREE_LANDING,
  categoryLandingPath,
  landingPath,
  type Landing,
} from '@/lib/landings';
import { EVENT_CATEGORIES, type EventCategory } from '@/lib/taxonomy';

// The two lists every browse menu is built from — the "More" panel on the
// homepage strip and the mobile drawer both show the same thing, so they agree
// on what exists and how many there are of it.
//
// Where they lead matters as much as what they say. The menus are on every
// page of the site, so whatever they point at is what the site tells a search
// engine is important — and all of it used to point at `/calendario?category=`,
// addresses that ask not to be indexed, while /conciertos and /teatro were
// linked from the footer alone. A category or a collection with a page of its
// own is linked there; the calendar's filter remains for the ones without.

export type NavLink = {
  href: string;
  label: string;
  /** Left off when the number would not be a promise this menu can keep. */
  count?: number;
};

/**
 * The collections whose landing asks exactly the same question. The others
 * read titles as well as categories, so no landing lists what they list.
 */
const VIBE_LANDINGS: Partial<Record<EventVibe, Pick<Landing, 'filter' | 'free' | 'cheap'>>> = {
  gratis: { filter: FREE_LANDING, free: true },
  'menos-de-10000': { filter: CHEAP_LANDING, free: false, cheap: true },
};

function categoryHref(category: EventCategory): string {
  return categoryLandingPath(category) ?? `/calendario?category=${category}`;
}

function vibeHref(vibe: EventVibe): string {
  const landing = VIBE_LANDINGS[vibe];
  return landing ? landingPath(landing) : `/calendario?vibe=${vibe}`;
}

export type NavCounts = { categories: CategoryCount[]; vibes: VibeCount[] };

/**
 * How many events stand behind each link of the menus. A number in a link is a
 * promise about the page it opens, so each one is counted over the listing its
 * own page draws: the calendar's next few weeks for a calendar filter, the
 * whole catalogue for a landing.
 *
 * Only the tallies are cached, not the two listings they are read from. The
 * menus are in the header of every page, and unpacking hundreds of rows on
 * each render to print twenty numbers is compute the host charges for.
 */
async function loadNavCounts(): Promise<NavCounts> {
  const [calendar, upcoming] = await Promise.all([getCalendarShows(), getAllUpcomingShows()]);

  const inCalendar = countListedShowCategories(calendar);
  const categories = new Map(
    EVENT_CATEGORIES.map((category) => [
      category,
      categoryLandingPath(category)
        ? landingCount(upcoming, { free: false, category })
        : (inCalendar.get(category) ?? 0),
    ])
  );

  return {
    categories: rankCategoryCounts(categories),
    vibes: countVibes(calendar).map(({ vibe, count }) => {
      const landing = VIBE_LANDINGS[vibe];
      return { vibe, count: landing ? landingCount(upcoming, landing) : count };
    }),
  };
}

export const getNavCounts = cachedListing('nav-counts-2', loadNavCounts);

/** The idea-led collections (src/lib/event-vibes.ts), in their curated order. */
export async function getVibeNavLinks(locale: Locale): Promise<NavLink[]> {
  const { vibes } = await getNavCounts();

  return vibes.map(({ vibe, count }) => ({
    href: vibeHref(vibe),
    label: eventVibeLabel(locale, vibe),
    count,
  }));
}

/** Every category with something on, busiest first — the homepage strip. */
export async function getCategoryStripLinks(locale: Locale): Promise<NavLink[]> {
  const { categories } = await getNavCounts();

  return categories.map(({ category, count }) => ({
    href: categoryHref(category),
    label: eventCategoryLabel(locale, category),
    count,
  }));
}

/**
 * The same list for the menus that print the ideas above it, minus whatever an
 * idea already carries. "Gastronomía" is both a taxonomy slug and a collection,
 * and a menu that prints the word twice, two blocks apart, reads as a bug
 * rather than as two ways in; the idea keeps it, because it reaches the
 * listings the slug misses.
 */
export async function getCategoryNavLinks(locale: Locale): Promise<NavLink[]> {
  const { categories } = await getNavCounts();

  return categories
    .filter(({ category }) => !isEventVibe(category))
    .map(({ category, count }) => ({
      href: categoryHref(category),
      label: eventCategoryLabel(locale, category),
      count,
    }));
}

export async function getBrowseNav(
  locale: Locale
): Promise<{ vibes: NavLink[]; categories: NavLink[] }> {
  const [vibes, categories] = await Promise.all([
    getVibeNavLinks(locale),
    getCategoryNavLinks(locale),
  ]);
  return { vibes, categories };
}
