import type { Prisma } from '@prisma/client';

// Retiring a show the source has stopped offering.
//
// `isActive` is what src/lib/data/showFilters.ts calls "live at the source",
// and every listing query filters on it. Until this module existed nothing ever
// set it to `false`: the scraper's upsert wrote `isActive: true` on create and
// on update, so a row could only ever be born active and stay that way. A show
// whose page had been deleted therefore kept its tile forever — and kept
// whatever price it last held, which is how four GAM listings went on offering
// tickets at a hundred times their real price months after the pages behind
// them had 404'd.
//
// Deleting is the cleanup job's business, not this one's (see
// src/lib/event-cleanup.ts, which removes rows once their dates have passed).
// A scan only decides what is still on offer, and it says so in a way a later
// scan can take back: a show that reappears is upserted active again.
//
// Three things must all hold before a row comes off the site, because each on
// its own has been observed to lie:
//
//   1. the run that is judging it actually stored something (canRetireShows);
//   2. no scan has re-confirmed the show in days (staleShowCutoff);
//   3. the show's own page is gone, not merely unlisted (isGoneStatus).
//
// The third is what keeps this honest. "Absent from the listing" looked like
// enough until the catalogue was measured against it: municipal.cl publishes
// 404 shows across seven API pages and the adapter reads only the first, so
// nine real, still-selling productions — Romeo y Julieta, Asmik Grigorian,
// Bach Santiago 56 — are invisible to every scan and would have been retired
// on the strength of that absence. Incomplete discovery is a bug in the
// adapter; it must never read as a cancelled show.

/**
 * How long a show may go unseen before its page is worth checking.
 *
 * Not "missing from this run" — adapters swallow their own partial failures.
 * gamScraper, for one, catches a failed discipline listing and a failed detail
 * page alike and carries on with fewer shows. Three days is three consecutive
 * misses at the daily cron's cadence, which no transient fault survives.
 */
export const STALE_SHOW_GRACE_DAYS = 3;

/**
 * The moment before which an unseen show becomes a candidate. Takes the run's
 * own start time rather than reading the clock, so every venue in one scan is
 * judged against the same instant.
 */
export function staleShowCutoff(runStartedAt: Date, graceDays = STALE_SHOW_GRACE_DAYS): Date {
  return new Date(runStartedAt.getTime() - graceDays * 24 * 60 * 60 * 1000);
}

/**
 * A venue's shows that no scan has re-confirmed since `cutoff`. Candidates
 * only — each still has to have its page checked before anything happens to
 * it. Scoped to one theater because that is the only scope a single scrape can
 * speak for.
 */
export function vanishedShowWhere(theaterId: string, cutoff: Date): Prisma.ShowWhereInput {
  return {
    theaterId,
    isActive: true,
    lastSeenAt: { lt: cutoff },
  };
}

/**
 * The only answers that mean the event is off: the source says this page does
 * not exist. Everything else keeps the show — a 403 or a 406 is the host
 * refusing the crawler (Songkick answers 406 to two thirds of our requests
 * while serving those same pages to people), a 5xx is the host having a bad
 * day, and a network error is as likely to be our end as theirs. None of them
 * is evidence about whether tickets are still on sale.
 */
export const SHOW_GONE_STATUSES = [404, 410] as const;

export function isGoneStatus(status: number | null): boolean {
  return status != null && (SHOW_GONE_STATUSES as readonly number[]).includes(status);
}

/**
 * How many pages one venue may be asked about in a single run. The candidate
 * set is normally tiny — eighteen across the whole catalogue when this was
 * written — but a venue that changes every one of its URLs at once would
 * otherwise add hundreds of requests to a scan that already has a time budget.
 * The remainder is simply checked by the next run.
 */
export const MAX_RETIREMENT_PROBES = 40;

/**
 * Whether a finished run is trustworthy enough to retire anything.
 *
 * A scan that stored nothing is the signature of a broken adapter — markup
 * changed, an API moved, a host started answering with an interstitial. During
 * a site migration its URLs may all 404 at the same moment, which would let
 * even the page check above condemn a whole catalogue, so an empty harvest
 * retires nothing and the shows wait for a run that works.
 */
export function canRetireShows(upserted: number): boolean {
  return upserted > 0;
}
