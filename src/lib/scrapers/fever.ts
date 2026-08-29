// ---- Fever Santiago ---------------------------------------------------------
//
// Fever sells the Candlelight concerts and the rest of Santiago's experiential
// programme, and the catalogue had none of it. The reason is a split: the
// listing pages publish an `ItemList` of plan URLs and nothing else, while each
// plan page publishes a full schema.org `Event`. The generic adapter reads only
// the page it is pointed at, so pointing it at the listing found zero events
// and pointing it at a plan would mean hardcoding one plan.
//
// This adapter closes that gap and nothing more: read the ItemList, then read
// the plan pages it names with the same JSON-LD extractor every other source
// uses.

import { PAST_GRACE_MS } from './dates';
import { fetchText, mapLimit } from './http';
import { extractJsonLdEventsFromHtml, jsonLdNodes } from './jsonld';
import type { ScrapedShow, TheaterScraper } from './types';

const DEFAULT_LISTINGS = [
  'https://feverup.com/es/santiago/candlelight',
  'https://feverup.com/es/santiago',
];

const DETAIL_CONCURRENCY = 4;
// Plan pages are heavy (over a megabyte each), so the scan is deliberately
// capped; what it drops is the tail of a listing already sorted by relevance.
const MAX_DETAIL_PAGES = 40;

/** Plan URLs (`/m/<id>`) named by a listing's ItemList. */
export function feverPlanUrls(html: string): string[] {
  const urls: string[] = [];
  for (const node of jsonLdNodes(html)) {
    if (!node?.itemListElement) continue;
    for (const item of node.itemListElement) {
      const url = item?.url ?? item?.item?.['@id'] ?? item?.item?.url;
      if (typeof url === 'string' && /feverup\.com\/m\/\d+/.test(url)) urls.push(url.split('?')[0]);
    }
  }
  return [...new Set(urls)];
}

export const feverScraper: TheaterScraper = {
  key: 'fever',
  async fetchShows(theater) {
    const listings = [
      ...new Set([
        ...(theater.eventSources ?? []).filter((u) => u.includes('feverup.com')),
        ...DEFAULT_LISTINGS,
      ]),
    ].slice(0, 3);

    const planUrls = new Set<string>();
    const failures: string[] = [];
    for (const listing of listings) {
      try {
        for (const url of feverPlanUrls(await fetchText(listing, { timeoutMs: 30000 }))) {
          planUrls.add(url);
        }
      } catch (e) {
        failures.push(`${listing}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (failures.length === listings.length) {
      throw new Error(`all ${listings.length} listing(s) unreachable — ${failures.join('; ')}`);
    }

    const now = Date.now();
    const shows: ScrapedShow[] = [];
    await mapLimit([...planUrls].slice(0, MAX_DETAIL_PAGES), DETAIL_CONCURRENCY, async (url) => {
      try {
        const html = await fetchText(url, { timeoutMs: 30000 });
        for (const show of extractJsonLdEventsFromHtml(html, url)) {
          // A plan sells many sessions and its Event node names the next one;
          // a listing that still links a finished plan is not worth a row.
          const at = show.startsAt?.getTime();
          if (at != null && at < now - PAST_GRACE_MS) continue;
          // The plan page is the link a reader needs, and it is also what makes
          // the row stable across runs — so it is the id, not the node's `url`.
          shows.push({ ...show, externalId: url, sourceUrl: show.sourceUrl ?? url });
        }
      } catch {
        // One plan page that would not open never hides the rest.
      }
    });

    return [...new Map(shows.map((s) => [s.externalId, s])).values()];
  },
};
