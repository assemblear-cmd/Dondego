import { prisma } from '@/lib/prisma';
import { upcomingShowWhere } from '@/lib/data/showFilters';
import { EVENT_CATEGORIES, type EventCategory } from '@/lib/taxonomy';

export type CategoryCount = { category: EventCategory; count: number };

function isEventCategory(value: string): value is EventCategory {
  return (EVENT_CATEGORIES as readonly string[]).includes(value);
}

/**
 * Categories that have at least one event, busiest first (ties keep the
 * canonical taxonomy order) — the order the category strip renders in.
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

/**
 * Site-wide upcoming-event counts per aggregator category: active scraped
 * shows plus published organizer events. Only categories with at least one
 * event are returned, busiest first (ties keep the canonical taxonomy order),
 * so navigation strips can render exactly what has content.
 */
export async function getEventCategoryCounts(): Promise<CategoryCount[]> {
  const now = new Date();

  const [shows, events] = await Promise.all([
    prisma.show.findMany({
      // Same rule the listings use, so a category never counts events the
      // pages behind it will not show.
      where: upcomingShowWhere(now),
      select: { categories: true },
    }),
    prisma.event.findMany({
      where: { status: 'PUBLISHED', isPublished: true, startsAt: { gte: now } },
      select: { category: true },
    }),
  ]);

  const counts = new Map<EventCategory, number>();
  const add = (category: EventCategory) => counts.set(category, (counts.get(category) ?? 0) + 1);

  for (const show of shows) {
    const categories = new Set(show.categories.filter(isEventCategory));
    if (categories.size === 0) categories.add('otros');
    categories.forEach(add);
  }
  for (const event of events) {
    add(isEventCategory(event.category) ? event.category : 'otros');
  }

  return rankCategoryCounts(counts);
}
