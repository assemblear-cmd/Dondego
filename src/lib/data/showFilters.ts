import type { Prisma } from '@prisma/client';

// What makes a scraped show fit to appear on the site. One definition, used by
// every listing query and by the category counts, so the strip can never
// promise events the pages will not show.
//
// Three things disqualify a show:
//   * it is no longer live at the source (`isActive` — the cleanup job flips it
//     off once a successful scrape stops returning the show);
//   * it has no link back to the source event, so a visitor who clicks has
//     nowhere to buy or read more;
//   * its date has passed, or it never had one and has not been seen for a
//     while (an undated entry nobody re-confirms is a ghost).

/** An undated show stays listed only while the scraper keeps re-confirming it. */
export const UNDATED_SHOW_FRESHNESS_DAYS = 7;

export function daysAgo(now: Date, days: number): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

/** Live at the source and linkable — the part every listing shares. */
export function listableShowWhere(): Prisma.ShowWhereInput {
  return {
    isActive: true,
    sourceUrl: { not: null },
    NOT: { sourceUrl: '' },
  };
}

/**
 * Upcoming shows for open-ended listings (homepage feed, venue pages):
 * anything still to come, plus recently re-confirmed undated entries.
 */
export function upcomingShowWhere(
  now: Date,
  freshnessDays = UNDATED_SHOW_FRESHNESS_DAYS
): Prisma.ShowWhereInput {
  return {
    ...listableShowWhere(),
    OR: [
      { startsAt: { gte: now } },
      { startsAt: null, endsAt: null, lastSeenAt: { gte: daysAgo(now, freshnessDays) } },
    ],
  };
}

/**
 * Everything a reader can still go to: what is to come, and the runs already
 * under way.
 *
 * `upcomingShowWhere` reads a start time and nothing else, so an exhibition
 * dropped out of its venue's page, its category's and the sitemap on the
 * morning after it opened, with weeks left to see it. A run with no recorded
 * end is not assumed to be still going, the same rule as `showsInRangeWhere`.
 */
export function currentShowWhere(
  now: Date,
  freshnessDays = UNDATED_SHOW_FRESHNESS_DAYS
): Prisma.ShowWhereInput {
  return {
    ...listableShowWhere(),
    OR: [
      { startsAt: { gte: now } },
      { startsAt: { lt: now }, endsAt: { gte: now } },
      { startsAt: null, endsAt: null, lastSeenAt: { gte: daysAgo(now, freshnessDays) } },
    ],
  };
}

/**
 * Shows available inside a date window (calendar, weekend, single day).
 *
 * Besides shows that start in the window this matches multi-day runs — an
 * exhibition, a season — that opened earlier and are still going. They are on
 * that day just as much as a one-night concert, and the start-only filter this
 * replaces hid every one of them after its opening date.
 *
 * A run with no recorded `endsAt` is not assumed to still be running: only an
 * end date reaching into the window keeps it listed.
 */
export function showsInRangeWhere(gte: Date, lt?: Date): Prisma.ShowWhereInput {
  return {
    ...listableShowWhere(),
    OR: [
      { startsAt: { gte, ...(lt ? { lt } : {}) } },
      { startsAt: { lt: gte }, endsAt: { gte } },
    ],
  };
}
