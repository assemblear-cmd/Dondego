// Covers a listing did not give us, read from each event's own page.
//
// Written for Meetup, whose listing prints the same stock graphic for every
// event (see ./meetup.ts), and shared with any source whose feed has no
// artwork at all — an .ics calendar has no field for it.

import { scrapedCoverImage } from '@/lib/cover-image';

import { metaContent } from './html';
import { fetchText, mapLimit } from './http';
import type { ScrapedShow } from './types';

// The listing has carried a dozen events at a time; the ceiling is what keeps a
// day when Meetup lists far more from turning into a request per event.
const MAX_COVER_LOOKUPS = 30;
const COVER_LOOKUP_CONCURRENCY = 6;
const COVER_TIMEOUT_MS = 8000;

/**
 * The artwork an event page claims for itself, or null when the page offers
 * nothing better than what the listing already gave us — a group with no photo
 * of its own prints the same stock cover here too.
 */
export function eventPageCover(html: string, pageUrl: string): string | null {
  return scrapedCoverImage(metaContent(html, 'og:image'), pageUrl);
}

/**
 * Fills in the covers the listing did not give us, in place, from each event's
 * own page. Best-effort: an event page that will not answer leaves the listing
 * as it was — without a usable cover, which the tile draws its placeholder for.
 */
export async function fillCoversFromEventPages(shows: ScrapedShow[]): Promise<void> {
  // `scrapedCoverImage` is the same judgement the upsert will make, so this
  // asks exactly the right question: would this listing reach a reader with a
  // poster? A stock cover counts as no cover.
  const coverless = shows
    .filter((show) => show.sourceUrl && !scrapedCoverImage(show.imageUrl, show.sourceUrl))
    .slice(0, MAX_COVER_LOOKUPS);

  await mapLimit(coverless, COVER_LOOKUP_CONCURRENCY, async (show) => {
    const pageUrl = show.sourceUrl!;
    try {
      const html = await fetchText(pageUrl, { timeoutMs: COVER_TIMEOUT_MS });
      const cover = eventPageCover(html, pageUrl);
      if (cover) show.imageUrl = cover;
    } catch {
      // One unreachable event page never fails the source: the listing itself
      // was read, and every other field of this show with it.
    }
  });
}
