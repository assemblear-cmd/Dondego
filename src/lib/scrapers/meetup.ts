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

import { fillCoversFromEventPages } from './covers';
import { extractJsonLdEvents } from './jsonld';
import type { ScrapedShow, TheaterScraper } from './types';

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

export { eventPageCover, fillCoversFromEventPages } from './covers';
