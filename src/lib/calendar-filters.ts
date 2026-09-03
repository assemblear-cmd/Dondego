import { isEventVibe, type EventVibe } from '@/lib/event-vibes';
import { EVENT_CATEGORIES, type EventCategory } from '@/lib/taxonomy';

// What /calendario is filtered by, and how a chip links to its own filter.
//
// The two rows of the strip — the ideas a reader browses by ("Gratis", "Con
// niños") and the categories they browse by kind — are alternatives, not
// layers. The bar marks a single entry as current and prints, beside each
// label, how many events the whole listing holds under it; a second filter
// running underneath breaks both promises at once, which is what "Gratis 24"
// standing over a single free nightlife event was. One filter at a time keeps
// what is highlighted equal to what is listed, and the number beside it equal
// to how many.

function isEventCategory(value: unknown): value is EventCategory {
  return typeof value === 'string' && (EVENT_CATEGORIES as readonly string[]).includes(value);
}

/** The calendar's filter: one idea, or one category, or nothing. */
export type CalendarFilter = { vibe?: EventVibe; category?: EventCategory };

/**
 * The filter a request asks for. A URL that names both — an old bookmark, a
 * link shared before this rule — is read as the idea it names, the one the
 * heading prints under the title, and the category in it is dropped rather
 * than left to narrow the page invisibly.
 */
export function readCalendarFilter(params: { vibe?: string; category?: string }): CalendarFilter {
  if (isEventVibe(params.vibe)) return { vibe: params.vibe };
  if (isEventCategory(params.category)) return { category: params.category };
  return {};
}

/** Where a chip points: at its own filter alone, or at the whole calendar. */
export function calendarFilterHref(filter: CalendarFilter = {}): string {
  const params = new URLSearchParams();
  if (filter.vibe) params.set('vibe', filter.vibe);
  else if (filter.category) params.set('category', filter.category);
  const query = params.toString();
  return query ? `/calendario?${query}` : '/calendario';
}
