// ---- Centro Cultural La Moneda (cclm.cl) -----------------------------------
//
// The biggest gap the audit found: the venue programmes talks, festivals,
// workshops and film every week and the site carries no schema.org markup at
// all, so the generic JSON-LD adapter read zero events off it.
//
// The activity listings are server-rendered and short — each links only to what
// is currently on — so they are the enumeration. Each activity page then states
// its own coordinates in a fixed block:
//
//   <div class="coordinates__date">Sábado 05 de septiembre, 2026</div>
//   <div class="coordinates__time">15:00 horas</div>
//   <div class="singles--coordinates"><span…>Sala de cine | Nivel -2</span></div>
//   <div class="singles--coordinates"><span…>Entrada liberada</span></div>
//
// and, when the activity takes bookings, links its ticketing page with the day
// already machine-readable — `/ticketera/?pid=570432&agenda=05-09-2026`. That
// link is trusted first; the Spanish date line is the fallback.

import { parseSpanishDateRange, santiagoTime, withSantiagoTime } from './dates';
import { decodeEntities, metaContent } from './html';
import { fetchText, mapLimit } from './http';
import type { ScrapedShow, TheaterScraper } from './types';

const CCLM_ORIGIN = 'https://www.cclm.cl';

/** The listing pages that name what is currently programmed. */
const DEFAULT_LISTINGS = [
  `${CCLM_ORIGIN}/actividades-y-talleres/actividades/`,
  `${CCLM_ORIGIN}/actividades-y-talleres/talleres/`,
];

const DETAIL_CONCURRENCY = 4;
const MAX_DETAIL_PAGES = 60;

/** Activity and exhibition pages linked from a listing. */
export function cclmDetailLinks(html: string): string[] {
  const links = [
    ...html.matchAll(/href="(https:\/\/www\.cclm\.cl\/(?:actividades|exposiciones)\/[^"#?]+)"/gi),
  ].map((m) => m[1].replace(/\/?$/, '/'));
  // The exhibition section's own index pages ("futuras-exposiciones",
  // "exposiciones-anteriores"…) sit under the same path but are not events.
  const sections = /\/(exposiciones-anteriores|futuras-exposiciones|catalogos-online|itinerancias)\/$/i;
  return [...new Set(links.filter((u) => !sections.test(u)))];
}

function firstBlock(html: string, className: string): string | null {
  const re = new RegExp(`<div class="${className}"[^>]*>([\\s\\S]*?)</div>`, 'i');
  const value = html.match(re)?.[1];
  return value ? decodeEntities(value) : null;
}

/** `…/ticketera/?pid=570432&agenda=05-09-2026` — the day, stated as data. */
export function cclmAgendaDate(html: string): Date | null {
  const m = html.match(/agenda=(\d{2})-(\d{2})-(\d{4})/);
  if (!m) return null;
  const d = santiagoTime(+m[3], +m[2] - 1, +m[1]);
  return isNaN(d.getTime()) ? null : d;
}

/** "15:00 horas", "19:00 y 21:30 horas" — the first function of the day. */
export function cclmTime(text: string | null): { hour: number; minute: number } | null {
  const m = text?.match(/(\d{1,2})[:.](\d{2})/);
  if (!m) return null;
  const hour = +m[1];
  const minute = +m[2];
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

/** Every coordinates line that is not the date or the time. */
function coordinateLines(html: string): string[] {
  return [...html.matchAll(/<div class="singles--coordinates">([\s\S]*?)<\/div>/gi)]
    .map((m) => decodeEntities(m[1]))
    .filter(Boolean);
}

const ADMISSION = /entrada|liberad|gratui|\$\s?\d/i;

/**
 * What the page says about admission. "Entrada liberada" is a fact worth
 * storing; a page that says nothing leaves the price unknown rather than free.
 */
export function cclmPriceText(html: string): string | null {
  return coordinateLines(html).find((line) => ADMISSION.test(line)) ?? null;
}

export function cclmShowFromPage(html: string, url: string, now = Date.now()): ScrapedShow | null {
  const suffix = /\s*[-–]\s*Centro Cultural La Moneda\s*$/i;
  const title =
    metaContent(html, 'og:title')?.replace(suffix, '').trim() ||
    decodeEntities(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '').replace(suffix, '').trim();
  if (!title) return null;

  const dateLine = firstBlock(html, 'coordinates__date');
  const timeLine = firstBlock(html, 'coordinates__time');
  const time = cclmTime(timeLine);

  // The ticketing link states the day unambiguously; the printed line is read
  // only when there is none, and it may describe a run ("04 al 06 de
  // septiembre") rather than a single day.
  const fromAgenda = cclmAgendaDate(html);
  const printed = dateLine
    ? parseSpanishDateRange(dateLine, { hour: time?.hour ?? 19, minute: time?.minute ?? 0, now })
    : { startsAt: null, endsAt: null };

  let startsAt = fromAgenda ?? printed.startsAt;
  if (startsAt && time) startsAt = withSantiagoTime(startsAt, time.hour, time.minute);

  const venueLine = coordinateLines(html).find((line) => !ADMISSION.test(line));

  return {
    externalId: url,
    title,
    description: metaContent(html, 'og:description') ?? null,
    startsAt,
    endsAt: printed.endsAt,
    // The venue line reads "Sala de cine | Nivel -2"; the hall is the useful half.
    venue: venueLine ? venueLine.split('|')[0].trim() : 'Centro Cultural La Moneda',
    category: null,
    priceText: cclmPriceText(html),
    priceCents: null,
    currency: 'CLP',
    sourceUrl: url,
    imageUrl: metaContent(html, 'og:image') ?? null,
  };
}

export const cclmScraper: TheaterScraper = {
  key: 'cclm',
  async fetchShows(theater) {
    const listings = [
      ...new Set([
        ...(theater.eventSources ?? []).filter((u) => u.includes('cclm.cl')),
        ...DEFAULT_LISTINGS,
      ]),
    ].slice(0, 4);

    const detailUrls = new Set<string>();
    const failures: string[] = [];
    for (const listing of listings) {
      try {
        for (const link of cclmDetailLinks(await fetchText(listing, { timeoutMs: 25000 }))) {
          detailUrls.add(link);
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
    await mapLimit([...detailUrls].slice(0, MAX_DETAIL_PAGES), DETAIL_CONCURRENCY, async (url) => {
      try {
        const show = cclmShowFromPage(await fetchText(url, { timeoutMs: 25000 }), url, now);
        // A page whose coordinates block held no date says nothing about when
        // to turn up — the listings carry standing workshop cycles alongside
        // dated events, and an undated row is not one of the latter.
        if (show?.startsAt) shows.push(show);
      } catch {
        // One activity page that would not open never hides the rest.
      }
    });

    return shows;
  },
};
