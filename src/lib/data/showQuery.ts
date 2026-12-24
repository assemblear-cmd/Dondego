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

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether a listing is a run already under way: an exhibition, a season, a
 * festival. Those are named by the day they close, since the day they opened is
 * no longer news. A club night that began an hour ago and ends at four in the
 * morning is not one — it is still tonight's, and "until Thursday" would
 * misplace it.
 */
export function isRunUnderWay<T extends { startsAt: Date | null; endsAt?: Date | null }>(
  show: T,
  now: Date
): show is T & { startsAt: Date; endsAt: Date } {
  if (!show.startsAt || !show.endsAt) return false;
  return (
    show.startsAt < now &&
    show.endsAt >= now &&
    show.endsAt.getTime() - show.startsAt.getTime() > DAY_MS
  );
}

/**
 * An entry a ticketing platform's own staff made to try their system out.
 * They are published like any other — "Evento TEST MENTA" was on sale at
 * $11.000 and in our sitemap — and only the name gives them away.
 *
 * Read narrowly on purpose. "Test drive", "Prueba de sonido" and a band called
 * Test are real evenings, so the word has to be the whole title or stand right
 * beside "evento".
 */
export function isTestListing(show: { title: string }): boolean {
  const title = show.title.trim();
  return (
    /^(evento|event)\s+(de\s+)?(test|prueba)\b/i.test(title) ||
    /^(test|prueba)\s+(evento|event)\b/i.test(title) ||
    /^(test|prueba)\s*\d*$/i.test(title)
  );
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
