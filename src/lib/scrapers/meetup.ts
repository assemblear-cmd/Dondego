// ---- Meetup Santiago --------------------------------------------------------
//
// Meetup's Santiago search page publishes a JSON-LD array of Events, and the
// generic extractor reads all of it — except the artwork. Every node's `image`
// is the group's stock cover, addressed relative to meetup.com
// (`/images/fallbacks/redesign/group-cover-5-square.webp`): the same
// pink-and-blue wash behind a yoga class in a park and a Kubernetes talk, and
// on our own origin a 404, which is what put a broken image on the SUNSET YOGA
// tile. The photo the organiser actually uploaded is on the event's own page,
// as og:image, so the covers are filled in from there.
//
// That costs one request per event, which is why this is an adapter of its own
// rather than a change to the generic path: the daily pass runs ~263 s of its
// 300 s ceiling over some 200 sources, so a per-event fetch it took everywhere
// would start dropping sources off the end of the run. Here it is one source
// and a bounded handful of pages.

import { scrapedCoverImage } from '@/lib/cover-image';

import { metaContent } from './html';
import { fetchText, mapLimit } from './http';
import { extractJsonLdEvents } from './jsonld';
import type { ScrapedShow, TheaterScraper } from './types';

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

export const meetupScraper: TheaterScraper = {
  key: 'meetup',
  async fetchShows(theater) {
    const urls = [
      ...new Set([...(theater.eventSources ?? []), theater.website].filter(Boolean)),
    ].slice(0, 2);

    const shows: ScrapedShow[] = [];
    for (const url of urls) {
      shows.push(...(await extractJsonLdEvents(url)));
    }

    // The listing prints an event once per section it appears in, so the same
    // event arrives several times over; covers are fetched after the dedup so a
    // repeated event costs one request rather than one per appearance.
    const unique = [...new Map(shows.map((show) => [show.externalId, show])).values()];
    await fillCoversFromEventPages(unique);

    // `teatro` is the JSON-LD extractor's default rather than anything Meetup
    // said, and a Meetup listing is a run club or a language exchange far more
    // often than a play. Cleared so runScrape derives the category from the
    // title and the source, exactly as it does for the generic adapter.
    return unique.map((show) => ({
      ...show,
      category: show.category === 'teatro' ? null : show.category,
    }));
  },
};
