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

/** Shows inside a date window (calendar, weekend, single day). */
export function showsInRangeWhere(gte: Date, lt?: Date): Prisma.ShowWhereInput {
  return {
    ...listableShowWhere(),
    startsAt: { gte, ...(lt ? { lt } : {}) },
  };
}
