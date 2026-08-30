// ---- Eventbrite Santiago ----------------------------------------------------
//
// Eventbrite is where Santiago's professional programme lives — fairs,
// conferences, courses, gamedev and startup nights — and none of it reached the
// catalogue: the search pages carry no Event JSON-LD, only a BreadcrumbList, so
// the generic adapter read zero.
//
// What the search page does carry is the same payload its React app renders
// from, inlined as `window.__SERVER_DATA__`. `search_data.events.results` is
// one object per event with the venue, the comuna, the local start time and the
// event's own URL, and `pagination.page_count` says how many more pages there
// are. Reading that costs one request per page and needs no per-event fetch.
//
// The AMP mirror (amp.eventbrite.cl) does publish an ItemList with full Event
// nodes, but only the first eight results — kept out of scope deliberately.

import { santiagoTime } from './dates';
import { fetchText } from './http';
import type { ScrapedShow, TheaterScraper } from './types';

const EVENTBRITE_SEARCH = 'https://www.eventbrite.cl/d/chile--santiago/all-events/';

// Enough for the catalogue Santiago actually carries (two pages at the time of
// writing) with room to grow, and a hard stop so a paging bug cannot loop.
const MAX_PAGES = 5;

// Eventbrite's edge answers a bare request with a challenge page rather than
// the search payload, so the ordinary Accept headers go with it.
const SEARCH_HEADERS = {
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'es-CL,es;q=0.9',
};

/**
 * The `window.__SERVER_DATA__ = {…};` object.
 *
 * Scanned brace by brace rather than matched with a regex: the payload is
 * ~700 KB of nested JSON containing every bracket character there is, and a
 * lazy regex stops at the first `};` inside a description.
 */
export function serverData(html: string): any | null {
  const marker = html.indexOf('window.__SERVER_DATA__');
  if (marker < 0) return null;
  const start = html.indexOf('{', marker);
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) {
      try {
        return JSON.parse(html.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** "2026-09-08" + "17:00" as a Santiago instant. */
export function eventbriteInstant(date: unknown, time: unknown): Date | null {
  if (typeof date !== 'string') return null;
  const d = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!d) return null;
  const t = typeof time === 'string' ? time.match(/^(\d{1,2}):(\d{2})/) : null;
  const at = santiagoTime(+d[1], +d[2] - 1, +d[3], t ? +t[1] : 0, t ? +t[2] : 0);
  return isNaN(at.getTime()) ? null : at;
}

export function eventbriteShows(data: any): ScrapedShow[] {
  const results: any[] = data?.search_data?.events?.results ?? [];
  const shows: ScrapedShow[] = [];
  for (const e of results) {
    const url = typeof e?.url === 'string' ? e.url.split('?')[0] : null;
    if (!url || !e?.name) continue;
    // A webinar with no room in Santiago is not a panorama for this site.
    if (e.is_online_event) continue;

    const venue = e.primary_venue ?? {};
    shows.push({
      externalId: String(e.id ?? url),
      title: String(e.name).trim(),
      description: e.summary ? String(e.summary).slice(0, 2000) : null,
      startsAt: eventbriteInstant(e.start_date, e.start_time),
      endsAt: eventbriteInstant(e.end_date, e.end_time),
      venue: venue?.name ? String(venue.name) : (venue?.address?.localized_address_display ?? null),
      category: null,
      // The search payload carries no ticket price, and does not say whether
      // the event is free either — so nothing is claimed about it.
      priceText: null,
      priceCents: null,
      currency: 'CLP',
      sourceUrl: url,
      imageUrl: typeof e?.image?.url === 'string' ? e.image.url : null,
    });
  }
  return shows;
}

export const eventbriteScraper: TheaterScraper = {
  key: 'eventbrite',
  async fetchShows(theater) {
    const base =
      (theater.eventSources ?? []).find((u) => u.includes('eventbrite.') && u.includes('/d/')) ??
      EVENTBRITE_SEARCH;

    const shows: ScrapedShow[] = [];
    let pageCount = 1;
    for (let page = 1; page <= Math.min(pageCount, MAX_PAGES); page++) {
      const url = page === 1 ? base : `${base}?page=${page}`;
      // The first page failing is the source being down; a later one failing
      // only costs the tail of the catalogue, so the loop stops rather than
      // throwing away the pages already read.
      let data: any;
      try {
        data = serverData(await fetchText(url, { timeoutMs: 25000, headers: SEARCH_HEADERS }));
      } catch (e) {
        if (page === 1) throw e;
        break;
      }
      if (!data) {
        if (page === 1) {
          throw new Error(`no __SERVER_DATA__ payload on ${url} — the search page changed shape`);
        }
        break;
      }
      pageCount = Number(data?.search_data?.events?.pagination?.page_count) || 1;
      shows.push(...eventbriteShows(data));
    }

    return [...new Map(shows.map((s) => [s.externalId, s])).values()];
  },
};
