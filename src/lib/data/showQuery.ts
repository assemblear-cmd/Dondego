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

/** Rows that may appear in a listing: active and reachable by a direct link. */
export function listableShowWhere(): Prisma.ShowWhereInput {
  return {
    isActive: true,
    sourceUrl: { not: null },
    NOT: { sourceUrl: '' },
  };
}

/**
 * Shows available inside `[start, endExclusive)`. Besides shows that start in
 * the window this matches multi-day runs (an exhibition, a season) that opened
 * earlier and are still running — they are on that day just as much as a
 * one-night concert, and the old start-only filter hid every one of them.
 */
export function showWindowWhere(start: Date, endExclusive: Date): Prisma.ShowWhereInput {
  return {
    OR: [
      { startsAt: { gte: start, lt: endExclusive } },
      { startsAt: { lt: start }, endsAt: { gte: start } },
    ],
  };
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
