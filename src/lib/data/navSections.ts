import type { Locale } from '@/i18n/config';
import { eventCategoryLabel, eventVibeLabel } from '@/i18n/homeNav';
import { getEventCategoryCounts } from '@/lib/data/categoryCounts';
import { getCalendarShows } from '@/lib/data/shows';
import { buildVibeContext, countVibes } from '@/lib/event-vibes';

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
 * listing they link to. Read anonymously on purpose: this menu renders on every
 * page for every visitor, and the shared listing cache is what keeps that free.
 * "Para ti" is therefore shown without a number — signed in, the page behind it
 * narrows to the reader's own picks, and a count from here would be describing
 * somebody else's.
 */
export async function getVibeNavLinks(locale: Locale): Promise<NavLink[]> {
  const shows = await getCalendarShows();
  const counts = countVibes(shows, buildVibeContext(shows));

  return counts.map(({ vibe, count }) => ({
    href: `/calendario?vibe=${vibe}`,
    label: eventVibeLabel(locale, vibe),
    count: vibe === 'para-ti' ? undefined : count,
  }));
}

/** The stored taxonomy, busiest first — the same list the top strip shows. */
export async function getCategoryNavLinks(locale: Locale): Promise<NavLink[]> {
  const counts = await getEventCategoryCounts();

  return counts.map(({ category, count }) => ({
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
