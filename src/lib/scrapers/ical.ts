// ---- Generic iCalendar (.ics) adapter --------------------------------------
//
// A municipal or WordPress calendar rarely carries schema.org markup, but the
// plugins behind them (Events Manager, The Events Calendar) publish the same
// calendar as iCalendar — a feed that already states, per event, exactly what a
// Show row needs: title, start, end, its own page and the venue line. Reading
// that instead of the rendered page means no date has to be guessed out of
// Spanish prose.
//
// Point a venue's `eventSources` at its .ics URL and set `adapter: 'ical'`.
// First used for lobarnechea.cl/events.ics.

import { fillCoversFromEventPages } from './covers';
import { PAST_GRACE_MS, isoToInstant, santiagoTime } from './dates';
import { fetchText } from './http';
import type { ScrapedShow, TheaterScraper } from './types';

/**
 * The feed's logical lines. RFC 5545 wraps anything over 75 octets onto the
 * next line with one leading space or tab, which is how a long URL arrives
 * split in two — join those back before anything is read.
 */
export function unfoldIcs(text: string): string[] {
  const lines: string[] = [];
  for (const raw of text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')) {
    if ((raw.startsWith(' ') || raw.startsWith('\t')) && lines.length > 0) {
      lines[lines.length - 1] += raw.slice(1);
    } else {
      lines.push(raw);
    }
  }
  return lines;
}

/** The escapes iCalendar text values carry: `\,` `\;` `\n` `\\`. */
function unescapeIcsText(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\([,;\\])/g, '$1')
    .trim();
}

/**
 * An iCalendar date-time as an instant.
 *
 * Three forms appear: `20260830T104500Z` (UTC), `20260830T074500` and
 * `VALUE=DATE:20260830` (both floating — the venue's own wall clock, which for
 * this catalogue is Santiago's).
 */
export function icsInstant(params: string, value: string): Date | null {
  const raw = value.trim();
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return isoToInstant(raw);
  const [, y, mo, d, hh, mi, , z] = m;
  if (z) {
    const t = Date.UTC(+y, +mo - 1, +d, +(hh ?? 0), +(mi ?? 0));
    return isNaN(t) ? null : new Date(t);
  }
  // A TZID naming a zone other than Santiago is rare in these feeds and would
  // need a full tz database to honour; reading it as Santiago wall-clock is the
  // same assumption every other adapter here makes.
  void params;
  return santiagoTime(+y, +mo - 1, +d, hh ? +hh : 0, mi ? +mi : 0);
}

export interface IcsEvent {
  uid: string | null;
  summary: string | null;
  description: string | null;
  url: string | null;
  location: string | null;
  categories: string | null;
  /** The event's cover, when the feed attaches one. */
  imageUrl: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
}

/**
 * The picture an `ATTACH` line points at, or null when it attaches something
 * else. Events Manager prints an event's featured image as
 * `ATTACH;FMTTYPE=image/jpeg:https://…/cover.jpeg`; the same property also
 * carries PDFs and inline base64, neither of which is a cover.
 */
function attachedImage(params: string, value: string): string | null {
  const url = value.trim();
  if (!/^https?:\/\//i.test(url)) return null;
  const type = params.match(/(?:^|;)FMTTYPE=([^;]+)/i)?.[1]?.trim().toLowerCase();
  if (type) return type.startsWith('image/') ? url : null;
  // No declared type: believe the file extension, and nothing else.
  return /\.(?:jpe?g|png|webp|gif|avif)(?:[?#]|$)/i.test(url) ? url : null;
}

export function parseIcs(text: string): IcsEvent[] {
  const events: IcsEvent[] = [];
  let current: IcsEvent | null = null;

  for (const line of unfoldIcs(text)) {
    if (line.startsWith('BEGIN:VEVENT')) {
      current = {
        uid: null, summary: null, description: null, url: null,
        location: null, categories: null, imageUrl: null, startsAt: null, endsAt: null,
      };
      continue;
    }
    if (line.startsWith('END:VEVENT')) {
      if (current) events.push(current);
      current = null;
      continue;
    }
    if (!current) continue;

    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const head = line.slice(0, colon);
    const value = line.slice(colon + 1);
    const semi = head.indexOf(';');
    const name = (semi < 0 ? head : head.slice(0, semi)).toUpperCase();
    const params = semi < 0 ? '' : head.slice(semi + 1);

    switch (name) {
      case 'UID': current.uid = value.trim(); break;
      case 'SUMMARY': current.summary = unescapeIcsText(value); break;
      case 'DESCRIPTION': current.description = unescapeIcsText(value); break;
      case 'URL': current.url = value.trim(); break;
      case 'LOCATION': current.location = unescapeIcsText(value); break;
      case 'CATEGORIES': current.categories = unescapeIcsText(value); break;
      // The first picture wins: it is the featured image, and later ones are
      // gallery shots.
      case 'ATTACH': current.imageUrl ??= attachedImage(params, value); break;
      case 'DTSTART': current.startsAt = icsInstant(params, value); break;
      case 'DTEND': current.endsAt = icsInstant(params, value); break;
    }
  }
  return events;
}

/** The venue line an .ics prints is "Name, street, comuna, city" — take the name. */
function venueName(location: string | null): string | null {
  if (!location) return null;
  const name = location.split(',')[0]?.trim();
  return name || null;
}

export function icsEventsToShows(text: string, feedUrl: string, now = Date.now()): ScrapedShow[] {
  const shows: ScrapedShow[] = [];
  for (const e of parseIcs(text)) {
    if (!e.summary) continue;
    // A calendar feed carries the venue's whole history; only what has not
    // finished is worth a Show row. An event with an end date is judged by it,
    // so a run that opened in August but closes in September stays.
    const over = (e.endsAt ?? e.startsAt)?.getTime();
    if (over != null && over < now - PAST_GRACE_MS) continue;

    const url = e.url ?? null;
    shows.push({
      externalId: url ?? e.uid ?? `${feedUrl}#${e.summary}`,
      title: e.summary,
      description: e.description ? e.description.slice(0, 2000) : null,
      startsAt: e.startsAt,
      endsAt: e.endsAt,
      venue: venueName(e.location),
      category: e.categories,
      sourceUrl: url,
      // The feed states no price. Municipal calendars are usually free, but
      // "usually" is not a fact about this event, so nothing is claimed.
      priceText: null,
      priceCents: null,
      currency: 'CLP',
      imageUrl: e.imageUrl,
    });
  }
  return [...new Map(shows.map((s) => [s.externalId, s])).values()];
}

export const icalScraper: TheaterScraper = {
  key: 'ical',
  async fetchShows(theater) {
    const urls = [...new Set([...(theater.eventSources ?? []), theater.website].filter(Boolean))]
      .filter((u) => u.includes('.ics') || u.includes('ical'))
      .slice(0, 3);
    if (urls.length === 0) {
      throw new Error('no .ics feed among this source’s eventSources');
    }

    const shows: ScrapedShow[] = [];
    const failures: string[] = [];
    for (const url of urls) {
      try {
        shows.push(...icsEventsToShows(await fetchText(url, { timeoutMs: 25000 }), url));
      } catch (e) {
        failures.push(`${url}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (failures.length === urls.length) {
      throw new Error(`all ${urls.length} calendar feed(s) unreachable — ${failures.join('; ')}`);
    }
    const unique = [...new Map(shows.map((s) => [s.externalId, s])).values()];
    // A calendar feed has no field for artwork, so every event it lists would
    // reach the site as a bare title tile. The poster is on the event's own
    // page; the lookup is the bounded, best-effort one written for Meetup.
    await fillCoversFromEventPages(unique);
    return unique;
  },
};
