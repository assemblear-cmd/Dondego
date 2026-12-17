import { parseSpanishDateRange } from './dates';
import { decodeEntities } from './html';
import { fetchJson } from './http';
import { isSantiagoRegion } from './region';
import { ticketeraCategories } from './ticketeraCategories';
import type { ScrapedShow, TheaterScraper } from './types';

// ---- Ticketmaster Chile ---------------------------------------------------
//
// ticketmaster.cl runs on Ticketmaster's Latin-American platform (Rendr +
// Boletius). Its event pages are rendered in the browser, so there is nothing
// in the served HTML to scrape, and the only schema.org block on the site
// describes the company rather than its events.
//
// The client app talks to a public JSON API on the same host, and that is where
// the catalogue actually lives:
//
//   GET /api/event/www.ticketmaster.cl/search/<term>
//     → { eventCount, eventList: [{ id, link, name, description, category,
//         thumbImage, homepageImage, venue: { name, address } }] }
//
// Two things it will not do: there is no way to ask for everything (an empty or
// wildcard term returns nothing), and every answer is capped at fifty events
// with no paging. So the catalogue is enumerated by sweeping short search terms
// and merging the answers by event id — a full page back means the server
// truncated, and that term is narrowed by another letter until the request
// budget runs out. The single letters alone bring back the great majority of a
// catalogue this size.
//
// The API states the venue and an address precise enough to tell Santiago from
// Temuco, but no start instant and no price: the date arrives as the same
// Spanish prose the cards print ("12 de Diciembre 2026", "Agosto 2026"), and
// ticket prices exist only inside the purchase flow. So dates are parsed from
// that text, and prices are left unset rather than guessed at.

const TICKETMASTER_HOST = 'www.ticketmaster.cl';
const TICKETMASTER_ORIGIN = `https://${TICKETMASTER_HOST}`;
const SEARCH_API = `${TICKETMASTER_ORIGIN}/api/event/${TICKETMASTER_HOST}/search`;

// The server's own page size. A response this long is a truncated answer.
const SEARCH_PAGE_SIZE = 50;

const TERM_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'.split('');
const MAX_TERM_LENGTH = 2;
// Requests one scan may spend on enumeration. The 36 seed terms always run; the
// remainder narrows whichever of them came back truncated.
const MAX_SEARCHES = 150;
const SEARCH_CONCURRENCY = 6;

const CURRENCY = 'CLP';

export interface TicketmasterApiEvent {
  id: number;
  /** Slug under /event/, e.g. "nombre-evento-2026". */
  link?: string | null;
  name?: string | null;
  /** The date line the cards print — "12 de Diciembre 2026", "Agosto 2026". */
  description?: string | null;
  category?: string | null;
  thumbImage?: string | null;
  homepageImage?: string | null;
  image?: string | null;
  venue?: {
    name?: string | null;
    address?: {
      city?: string | null;
      province?: string | null;
      street?: string | null;
    } | null;
  } | null;
}

interface SearchResponse {
  eventCount?: number;
  eventList?: TicketmasterApiEvent[];
}

/**
 * One API event as a show, or null when it is not one we can list.
 *
 * Dropped here: anything outside the Metropolitan Region (this is a Santiago
 * listing and the feed is national), and anything whose date line names no
 * month at all — "Anticipa tus planes con …" and friends are gift cards and
 * standing promotions dressed as events.
 */
export function ticketmasterEventToShow(
  event: TicketmasterApiEvent,
  now = Date.now()
): ScrapedShow | null {
  const link = event.link?.trim();
  const title = decodeEntities(event.name ?? '');
  if (!link || !title) return null;

  const venue = event.venue?.name ? decodeEntities(event.venue.name) : null;
  const address = event.venue?.address;
  if (!isSantiagoRegion(venue, address?.city, address?.province, address?.street)) return null;

  const { startsAt, endsAt } = parseSpanishDateRange(decodeEntities(event.description ?? ''), {
    now,
  });
  if (!startsAt) return null;

  const url = `${TICKETMASTER_ORIGIN}/event/${link}`;
  const category = event.category ? decodeEntities(event.category) : null;

  return {
    externalId: url,
    title,
    description: null,
    startsAt,
    endsAt,
    venue,
    category,
    categories: ticketeraCategories(category, title),
    // The API exposes no prices — they live behind the seat picker. Leaving
    // both unset is honest, and the price audit then has nothing to contradict.
    priceText: null,
    priceCents: null,
    currency: CURRENCY,
    sourceUrl: url,
    imageUrl: event.homepageImage ?? event.thumbImage ?? event.image ?? null,
  };
}

/** One search's answer, or why there was none. */
type SearchAnswer = { events: TicketmasterApiEvent[]; error: string | null };

async function search(term: string): Promise<SearchAnswer> {
  try {
    const data = await fetchJson<SearchResponse>(`${SEARCH_API}/${encodeURIComponent(term)}`, {
      timeoutMs: 12000,
    });
    return { events: Array.isArray(data.eventList) ? data.eventList : [], error: null };
  } catch (e) {
    // One term failing never blocks the sweep — but the reason is kept, because
    // every term failing is a different thing from a term matching nothing.
    return { events: [], error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * The catalogue, merged by event id: seeded with every single character, then
 * narrowing whichever terms the server truncated until the budget is spent.
 *
 * Throws when not one search was answered. From 8 October 2026 the API met
 * every request with `403 {"error":"request_rejected"}`; with each failure
 * swallowed term by term the sweep came back empty, the scan filed that as a
 * clean run that happened to find nothing, and the source sat in the report as
 * healthy for ten weeks while its last eighteen rows aged on the calendar. A
 * door shut on the whole sweep has to read as a failed source.
 */
export async function ticketmasterCatalog(): Promise<TicketmasterApiEvent[]> {
  const found = new Map<number, TicketmasterApiEvent>();
  const queue = [...TERM_ALPHABET];
  const queued = new Set(queue);
  let spent = 0;
  let answered = 0;
  let firstError: string | null = null;

  while (queue.length > 0 && spent < MAX_SEARCHES) {
    const batch = queue.splice(0, Math.min(SEARCH_CONCURRENCY, MAX_SEARCHES - spent));
    spent += batch.length;

    const answers = await Promise.all(
      batch.map(async (term) => [term, await search(term)] as const)
    );

    for (const [term, { events, error }] of answers) {
      if (error) firstError ??= error;
      else answered++;
      for (const event of events) {
        if (typeof event?.id === 'number') found.set(event.id, event);
      }
      // A full page means there is more behind it than the server will send.
      if (events.length >= SEARCH_PAGE_SIZE && term.length < MAX_TERM_LENGTH) {
        for (const letter of TERM_ALPHABET) {
          const narrower = term + letter;
          if (!queued.has(narrower)) {
            queued.add(narrower);
            queue.push(narrower);
          }
        }
      }
    }
  }

  if (answered === 0 && firstError) {
    throw new Error(`all ${spent} catalogue searches refused — ${firstError}`);
  }
  return [...found.values()];
}

export const ticketmasterScraper: TheaterScraper = {
  key: 'ticketmaster',
  async fetchShows() {
    const events = await ticketmasterCatalog();
    const now = Date.now();
    const shows = events
      .map((event) => ticketmasterEventToShow(event, now))
      .filter((show): show is ScrapedShow => show != null);
    return [...new Map(shows.map((show) => [show.externalId, show])).values()];
  },
};
