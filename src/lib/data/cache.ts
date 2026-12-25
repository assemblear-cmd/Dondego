import * as React from 'react';
import { revalidateTag, unstable_cache } from 'next/cache';

// `React.cache` exists only under the `react-server` export condition, which is
// the Server Components runtime these loaders actually run in. A unit test
// importing this module gets plain React, where it is undefined — so it is
// looked up at runtime and falls back to calling straight through. The fallback
// costs only the per-render deduplication, never correctness.
const perRequest: <Fn extends (...args: never[]) => unknown>(fn: Fn) => Fn =
  (React as { cache?: <Fn extends (...args: never[]) => unknown>(fn: Fn) => Fn }).cache ??
  ((fn) => fn);

// Cross-request caching for the public listing queries.
//
// Every public page is `force-dynamic` (the header personalizes for a signed-in
// reader), so Next caches none of them and each view ran the listing queries
// again: one homepage render alone made about ten, and `getUpcomingShows` was
// asked twice — once by the page, once by the weekend block. With a few
// readers that is a database kept permanently awake, which is what exhausted
// the Neon compute quota and took the site down on 2026-08-27.
//
// The fix caches the *data*, not the page, so personalization keeps working
// while the catalogue is read once per window and shared by every visitor.
// These listings are a scraped events catalogue refreshed by a daily cron.

/**
 * How long a cached listing may be served before it is loaded again: a day.
 *
 * It was five minutes, which sounds like a cache and was not one. The site has
 * a couple of thousand pages and most of its requests are crawlers, each
 * asking for a page nobody had asked for in the last five minutes — so nearly
 * every request was a render, 10 to 16 minutes of CPU a day against the 8 the
 * host's free plan averages out to.
 *
 * Nothing is stale for a day because of it. The catalogue changes when the
 * nightly scrape lands or when someone edits an event, and both drop every
 * entry through `revalidateListings`. What changes by itself is the time, and
 * that is what `NOW_REVALIDATE_SECONDS` and `keepUntil` are for.
 *
 * The pages and route handlers that are themselves kept for this long cannot
 * import it: Next reads `export const revalidate` without running the file, and
 * since 15 refuses anything there but a number. They carry the number, and
 * tests/unit/listing-revalidate-rule.test.ts fails when one drifts from this.
 */
export const LISTING_REVALIDATE_SECONDS = 86400;

/**
 * For the few listings that start at the present moment — the homepage, the
 * calendar, the weekend. An hour is how long an event that has begun may stay
 * at the top of them.
 */
export const NOW_REVALIDATE_SECONDS = 3600;

/**
 * Tag on every listing cache entry, so a scrape can publish its results at
 * once with `revalidateTag(LISTINGS_TAG)` instead of waiting out the window.
 */
export const LISTINGS_TAG = 'listings';

/**
 * Drops every cached listing at once, so a write that changes what the site
 * lists is visible on the next request instead of up to
 * `LISTING_REVALIDATE_SECONDS` later.
 *
 * Call it from anything that changes whether an event appears, where it
 * appears, or what a tile shows: moderation, publishing, deletion, and paid
 * homepage placements. The daily scrape does the same at the end of its run.
 * Missing a caller is not a crash — it is a reader looking at a stale
 * catalogue, which is exactly what an organizer reports as "my event is not
 * on the site".
 */
export function revalidateListings(): void {
  revalidateTag(LISTINGS_TAG);
}

/**
 * Keeps the page being rendered no longer than `instant`, for one whose words
 * are only true until then: "hoy" until midnight, "Comprar entradas" until the
 * event is over. A moment that has passed, or is further off than the page is
 * kept anyway, changes nothing.
 *
 * A route's own `revalidate` is a constant Next reads without running the
 * file, so it cannot say "until midnight". But a page is never kept longer
 * than the shortest-lived entry it read, and that one can be worked out here.
 */
export async function keepUntil(instant: Date, now: Date = new Date()): Promise<void> {
  const seconds = Math.ceil((instant.getTime() - now.getTime()) / 1000);
  if (seconds <= 0 || seconds >= LISTING_REVALIDATE_SECONDS) return;
  await unstable_cache(async () => true, ['keep-until', instant.toISOString()], {
    revalidate: seconds,
  })();
}

// A full ISO-8601 instant, and nothing else. Next's data cache serializes what
// it stores, so a `Date` comes back as a string and `startsAt.getTime()` would
// throw on a cache hit. The anchors matter: only a string that is *entirely* a
// timestamp is revived, so a title or a description that merely contains a date
// is left exactly as it was written.
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

/** Turns serialized timestamps back into `Date`s, in place of the strings. */
export function reviveDates<T>(value: T): T {
  if (typeof value === 'string') {
    return (ISO_INSTANT.test(value) ? new Date(value) : value) as T;
  }
  if (Array.isArray(value)) {
    return value.map(reviveDates) as T;
  }
  // Plain objects only: a Date that survived intact must not be walked into.
  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    const revived: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      revived[key] = reviveDates(entry);
    }
    return revived as T;
  }
  return value;
}

/**
 * Wraps a listing loader so its result is shared across requests for
 * `revalidate` seconds, and deduplicated within a single render.
 *
 * The loader must not read cookies or headers — `unstable_cache` forbids it,
 * and a per-visitor value has no business in a cache every visitor reads.
 * Ordering by a reader's own preferences happens after this, on the result.
 *
 * Arguments are part of the cache key, so a per-day or per-category loader
 * caches each variant separately.
 */
export function cachedListing<Args extends unknown[], Result>(
  key: string,
  loader: (...args: Args) => Promise<Result>,
  options: { revalidate?: number } = {}
): (...args: Args) => Promise<Result> {
  const shared = unstable_cache(loader, [key], {
    revalidate: options.revalidate ?? LISTING_REVALIDATE_SECONDS,
    tags: [LISTINGS_TAG],
  });

  // `perRequest` collapses the repeat calls inside one render (the homepage
  // asks for the upcoming shows twice); the cache above covers everything
  // between renders.
  return perRequest(async (...args: Args) => reviveDates(await shared(...args)));
}
