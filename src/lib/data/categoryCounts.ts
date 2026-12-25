import type { ListedShow } from '@/lib/data/shows';
import {
  EVENT_CATEGORIES,
  inEventCategory,
  listedCategories,
  type EventCategory,
} from '@/lib/taxonomy';

export type CategoryCount = { category: EventCategory; count: number };

/**
 * Whether a listing belongs under a category: the site's one rule
 * (`inEventCategory`), reading the listing's own slugs.
 */
export function listedShowInCategory(show: ListedShow, category: EventCategory): boolean {
  return inEventCategory(show.categories, category);
}

/**
 * How many of these listings each category holds. An event counts once per
 * category it declares, and one that declares none counts as "otros" — the
 * same rule the calendar pages use when they group by category.
 */
export function countListedShowCategories(shows: ListedShow[]): Map<EventCategory, number> {
  const counts = new Map<EventCategory, number>();

  for (const show of shows) {
    for (const category of listedCategories(show.categories)) {
      counts.set(category, (counts.get(category) ?? 0) + 1);
    }
  }

  return counts;
}

/**
 * Categories that have at least one event, busiest first (ties keep the
 * canonical taxonomy order) — the order a category strip renders in.
 *
 * `include` keeps a category in the strip even when it is empty: a visitor
 * filtered to it must still see where they are, instead of a strip with
 * nothing marked.
 */
export function rankCategoryCounts(
  counts: Map<EventCategory, number>,
  include?: EventCategory
): CategoryCount[] {
  return EVENT_CATEGORIES.filter(
    (category) => (counts.get(category) ?? 0) > 0 || category === include
  )
    .map((category) => ({ category, count: counts.get(category) ?? 0 }))
    .sort((a, b) => b.count - a.count);
}
