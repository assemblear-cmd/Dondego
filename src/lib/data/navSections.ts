import type { Locale } from '@/i18n/config';
import { eventCategoryLabel, eventVibeLabel } from '@/i18n/homeNav';
import { getEventCategoryCounts } from '@/lib/data/categoryCounts';
import { getCalendarShows } from '@/lib/data/shows';
import { countVibes, isEventVibe } from '@/lib/event-vibes';

// The two lists every browse menu is built from — the "More" panel on the
// homepage strip and the mobile drawer both show the same thing, so they agree
// on what exists and how many there are of it.

export type NavLink = {
  href: string;
  label: string;
  /** Left off when the number would not be a promise this menu can keep. */
  count?: number;
};

/**
 * The idea-led collections (src/lib/event-vibes.ts), counted over the very
 * listing they link to. Every collection is the same for everybody, so this
 * menu renders once for every visitor off the shared listing cache — which is
 * what keeps a counted menu free.
 */
export async function getVibeNavLinks(locale: Locale): Promise<NavLink[]> {
  const shows = await getCalendarShows();

  return countVibes(shows).map(({ vibe, count }) => ({
    href: `/calendario?vibe=${vibe}`,
    label: eventVibeLabel(locale, vibe),
    count,
  }));
}

/**
 * The stored taxonomy, busiest first — the same list the top strip shows, minus
 * whatever an idea already carries. "Gastronomía" is both a taxonomy slug and a
 * collection, and a menu that prints the word twice, two blocks apart, reads as
 * a bug rather than as two ways in; the idea keeps it, because it reaches the
 * listings the slug misses.
 */
export async function getCategoryNavLinks(locale: Locale): Promise<NavLink[]> {
  const counts = await getEventCategoryCounts();

  return counts
    .filter(({ category }) => !isEventVibe(category))
    .map(({ category, count }) => ({
      href: `/calendario?category=${category}`,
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
