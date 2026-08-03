import { getCalendarShows, isEventCategory, type ListedShow } from '@/lib/data/shows';
import { EVENT_CATEGORIES, type EventCategory } from '@/lib/taxonomy';

export type CategoryCount = { category: EventCategory; count: number };

/**
 * How many of these listings each category holds. An event counts once per
 * category it declares, and one that declares none counts as "otros" — the
 * same rule the calendar pages use when they group by category.
 */
export function countListedShowCategories(shows: ListedShow[]): Map<EventCategory, number> {
  const counts = new Map<EventCategory, number>();

  for (const show of shows) {
    const categories = new Set(show.categories.filter(isEventCategory));
    if (categories.size === 0) categories.add('otros');
    for (const category of categories) {
      counts.set(category, (counts.get(category) ?? 0) + 1);
    }
  }

  return counts;
}

/**
 * Category counts for the navigation strip, taken from the very listing the
 * strip links to (`/calendario`). Counting anything wider is how the strip
 * ended up advertising "Tecnología 2" and opening a page with none: the old
 * query had no horizon and counted undated shows, while the calendar only
 * ever lists the next few weeks. A number in a link is a promise about the
 * page behind it.
 *
 * Only categories with at least one event are returned, busiest first (ties
 * keep the canonical taxonomy order).
 */
export async function getEventCategoryCounts(): Promise<CategoryCount[]> {
  const counts = countListedShowCategories(await getCalendarShows());

  return EVENT_CATEGORIES.filter((category) => (counts.get(category) ?? 0) > 0)
    .map((category) => ({ category, count: counts.get(category)! }))
    .sort((a, b) => b.count - a.count);
}
