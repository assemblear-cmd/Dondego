import type { Prisma } from '@prisma/client';

// Pure query fragments for the scraped-show listings. Kept free of the Prisma
// client so they can be unit-tested without a database.

/**
 * A listed show must link straight to its own page on the source. Two things
 * fail that: no link at all, and a link to the venue's bare domain — both drop
 * the visitor on a generic site with no way to reach the event, so neither is
 * listed or kept (see the cleanup in src/lib/event-cleanup.ts).
 */
export function hasDirectLink(show: { sourceUrl?: string | null }): boolean {
  const url = show.sourceUrl?.trim();
  if (!url) return false;
  // Internal links for native events: "/events/<id>".
  if (url.startsWith('/')) return url.length > 1;

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const path = parsed.pathname.replace(/\/+$/, '');
    return path.length > 0 || parsed.search.length > 0;
  } catch {
    return false;
  }
}

// The SQL-side rules that used to live here — `listableShowWhere` and
// `showWindowWhere` — belong to src/lib/data/showFilters.ts, which is where
// every listing already read them from. The copies here were called by nothing
// but their own tests: the window rule in particular sat fully written while
// the listings ran a start-only filter that hid multi-day runs after opening
// night. What remains below is the in-memory half, which has no counterpart
// there.

/**
 * Whether a show has finished: its end has passed, or its start when no end
 * was recorded. A show with no dates at all is never "over" — there is nothing
 * to measure it against, and saying so would be inventing a date for it.
 */
export function isShowOver(
  show: { startsAt: Date | null; endsAt?: Date | null },
  now: Date
): boolean {
  const end = show.endsAt ?? show.startsAt;
  return end != null && end.getTime() < now.getTime();
}

/** Same window rule, applied to already-loaded rows (used by the audit script). */
export function isShowInWindow(
  show: { startsAt: Date | null; endsAt: Date | null },
  start: Date,
  endExclusive: Date
): boolean {
  if (!show.startsAt) return false;
  if (show.startsAt >= start && show.startsAt < endExclusive) return true;
  return show.startsAt < start && show.endsAt != null && show.endsAt >= start;
}
