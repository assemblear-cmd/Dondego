import { amountToMinorUnits } from '@/lib/money';

import {
  endOfSantiagoDay,
  isoToInstant,
  parseSpanishDateRange,
  santiagoParts,
  santiagoTime,
  withSantiagoTime,
  type DateRange,
} from './dates';
import { absoluteUrl, decodeEntities, metaContent, parseClpAmount, stripTags } from './html';
import { fetchJson, fetchText, mapLimit } from './http';
import { isSantiagoRegion } from './region';
import { ticketeraCategories } from './ticketeraCategories';
import type { ScrapedShow, TheaterScraper } from './types';

// ---- PuntoTicket ----------------------------------------------------------
//
// The largest ticketera in Chile, and until now a blank in the catalogue: its
// pages carry no schema.org markup at all, so the generic JSON-LD adapter read
// zero events off them.
//
// What it does have is a single server-rendered index of everything on sale.
// /todos is the whole national catalogue in one page — a few hundred <article>
// cards, each with the event's link, poster, venue-and-comuna, genre, title and
// dates. That is the enumeration; one request gets the lot.
//
// The cards stop at day precision and carry no price, so each event's own page
// is read afterwards for the exact time and the cheapest ticket. Two templates
// sit behind those links: the canonical /evento/<slug> page, which states both
// in structured markup, and bespoke marketing landings for the big tours, which
// state neither. For those the hour comes from the ticket calendar the site's own
// buy widget reads (/CalendarioEvento), which lists every session on sale. When
// that is silent too the show keeps its day and no hour: an unknown time is
// never filled in.

const PUNTOTICKET_ORIGIN = 'https://www.puntoticket.com';
const PUNTOTICKET_CATALOG = `${PUNTOTICKET_ORIGIN}/todos`;

const DETAIL_CONCURRENCY = 6;
// A ceiling on per-event requests, so a catalogue that suddenly doubles cannot
// stretch the nightly scan past its window. The Santiago share of /todos runs
// to roughly two hundred events.
const MAX_DETAIL_PAGES = 320;

// Every amount in PuntoTicket's sector table is the total the buyer pays,
// service charge included — the number worth showing.
const CURRENCY = 'CLP';

const PUNTOTICKET_SESSIONS = `${PUNTOTICKET_ORIGIN}/CalendarioEvento`;

// How many sessions of one event to ask the calendar about. They travel in the
// query string, and a daily tour can have hundreds on sale; the earliest are the
// ones that decide what the listing says.
const MAX_SESSIONS = 60;

// Boilerplate the site generates for every event page ("Compra tu entrada para
// X, miércoles 19 de agosto 2026 20:00 hrs. en Y."). That is a date line, not a
// description, and belongs nowhere near the card's summary.
const GENERATED_DESCRIPTION = /^compra tu entrada para/i;

export interface PuntoTicketListing {
  /** Absolute URL of the event's page — the card's link, canonical or landing. */
  url: string;
  /** PuntoTicket's own event code ("ABC123"), kept for cross-referencing. */
  eventId: string | null;
  title: string;
  /** "Movistar Arena - Santiago Centro" — venue and comuna, as printed. */
  venue: string | null;
  /** The genre the site files it under ("Reggaetón", "Fútbol", "Teatro"). */
  genre: string | null;
  /** "16 de agosto 2026", or a range "19 de agosto 2026 - 28 de octubre 2026". */
  dateText: string | null;
  imageUrl: string | null;
}

/** Every event card on /todos, in page order, deduplicated by link. */
export function parsePuntoTicketCatalog(html: string): PuntoTicketListing[] {
  const cards = new Map<string, PuntoTicketListing>();

  for (const match of html.matchAll(/<article[^>]*id="event_\d+"[\s\S]*?<\/article>/gi)) {
    const block = match[0];
    const href = block.match(/<a[^>]+href="([^"]+)"/i)?.[1];
    const url = href ? absoluteUrl(decodeEntities(href), PUNTOTICKET_ORIGIN) : null;
    const title = decodeEntities(
      block.match(/<h3[^>]*title="([^"]*)"/i)?.[1] ??
        block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)?.[1] ??
        ''
    );
    if (!url || !title) continue;

    // "<strong>Movistar Arena - Santiago Centro</strong> / Pop"
    const summary =
      block.match(/<p[^>]*class="[^"]*descripcion[^"]*"[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? '';
    const venue = decodeEntities(summary.match(/<strong>([\s\S]*?)<\/strong>/i)?.[1] ?? '') || null;
    const genre = decodeEntities(stripTags(summary).split('/').pop() ?? '') || null;

    cards.set(url, {
      url,
      eventId: block.match(/EventoID:([A-Za-z0-9]+)/)?.[1] ?? null,
      title,
      venue,
      genre,
      dateText:
        decodeEntities(
          block.match(/<p[^>]*class="[^"]*fecha[^"]*"[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? ''
        ) || null,
      imageUrl: block.match(/<img[^>]+src="([^"]+)"/i)?.[1] ?? null,
    });
  }

  return [...cards.values()];
}

export interface PuntoTicketDetail {
  /** The run as the event page states it: "19-08-2026", "…-… al …-…". */
  dates: DateRange;
  /** Curtain time, when the page gives one. */
  hour: ClockTime | null;
  priceCents: number | null;
  priceText: string | null;
  description: string | null;
}

type ClockTime = { hour: number; minute: number };

/**
 * "19-08-2026 al 28-10-2026" → the run it stands for, at the given time. With no
 * time it opens on Santiago midnight — "hour not given" — and closes with its
 * last day.
 */
function parseDdMmYyyy(text: string, time: ClockTime | null): DateRange {
  const days: number[] = [];
  for (const m of text.matchAll(/(\d{2})-(\d{2})-(\d{4})/g)) {
    const t = santiagoTime(
      +m[3],
      +m[2] - 1,
      +m[1],
      time?.hour ?? 0,
      time?.minute ?? 0
    ).getTime();
    if (!isNaN(t)) days.push(t);
  }
  if (days.length === 0) return { startsAt: null, endsAt: null };
  days.sort((a, b) => a - b);
  const last = new Date(days[days.length - 1]);
  return {
    startsAt: new Date(days[0]),
    endsAt: days.length > 1 ? (time ? last : endOfSantiagoDay(last)) : null,
  };
}

/** The showtime a page prints — "19:30 Hrs.", "a las 21:00 hrs". */
function parseHour(text: string): ClockTime | null {
  const m = text.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) return null;
  const hour = parseInt(m[1], 10);
  const minute = parseInt(m[2], 10);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

/**
 * What an event's own page adds to its index card: the exact curtain time, the
 * run's end, and the cheapest ticket.
 *
 * Only the canonical /evento/ template states these. Marketing landings reuse
 * <time> for countdowns and on-sale dates, which is why the date is read from
 * inside the <address> block and nowhere else — a landing has no <address>, so
 * it correctly yields nothing rather than a wrong date.
 */
export function parsePuntoTicketDetail(html: string): PuntoTicketDetail {
  const address = html.match(/<address[^>]*>([\s\S]*?)<\/address>/i)?.[1] ?? '';
  const stamps = [...address.matchAll(/<time[^>]+datetime="([^"]*)"/gi)].map((m) => m[1]);

  const description = metaContent(html, 'description') ?? metaContent(html, 'og:description');
  // A landing states its showtime only in that prose ("… este 20 de agosto a
  // las 21:00 hrs …"), so it is the fallback for the hour — but never for the
  // date, which the index already has right.
  const hour =
    parseHour(stamps.find((s) => /^\s*\d{1,2}:\d{2}\s*$/.test(s)) ?? '') ??
    parseHour(description?.match(/\b\d{1,2}:\d{2}\s*(?:hrs?\.?|horas)\b/i)?.[0] ?? '');

  const dateStamp = stamps.find((s) => /\d{2}-\d{2}-\d{4}/.test(s));
  const dates = dateStamp
    ? parseDdMmYyyy(dateStamp, hour)
    : { startsAt: null, endsAt: null };

  // "Precio desde" table: one cell per sector, every figure a total. The header
  // cell shares the class and holds no digits, so it drops out here.
  const amounts = [...html.matchAll(/class="[^"]*precio-total[^"]*"[^>]*>([\s\S]*?)</gi)]
    .map((m) => parseClpAmount(decodeEntities(m[1])))
    .filter((n): n is number => n != null && isFinite(n) && n > 0);
  const cheapest = amounts.length > 0 ? Math.min(...amounts) : null;

  return {
    dates,
    hour,
    priceCents: cheapest == null ? null : amountToMinorUnits(cheapest, CURRENCY),
    priceText:
      cheapest == null
        ? null
        : `${new Intl.NumberFormat('es-CL').format(Math.round(cheapest))} ${CURRENCY}`,
    description:
      description && !GENERATED_DESCRIPTION.test(description) ? description.slice(0, 600) : null,
  };
}

/** An index card as a show, before its own page has been read. */
export function puntoTicketListingToShow(
  listing: PuntoTicketListing,
  now = Date.now()
): ScrapedShow {
  // The index prints days only, so no hour is passed and none is assumed.
  const dates = parseSpanishDateRange(listing.dateText ?? '', { now });
  return {
    externalId: listing.url,
    title: listing.title,
    description: null,
    startsAt: dates.startsAt,
    endsAt: dates.endsAt,
    venue: listing.venue,
    category: listing.genre,
    categories: ticketeraCategories(listing.genre, listing.title),
    priceText: null,
    priceCents: null,
    currency: CURRENCY,
    sourceUrl: listing.url,
    imageUrl: listing.imageUrl,
  };
}

/** The same show once its own page has been read. */
export function puntoTicketEnrich(show: ScrapedShow, detail: PuntoTicketDetail): ScrapedShow {
  // The event page states the run exactly; the index only printed the day. When
  // the page says nothing (a landing), keep the index's dates and only move
  // them to the hour the page announced.
  const { hour } = detail;
  const atHour = (day: Date | null | undefined): Date | null =>
    day && hour ? withSantiagoTime(day, hour.hour, hour.minute) : (day ?? null);

  return {
    ...show,
    startsAt: detail.dates.startsAt ?? atHour(show.startsAt),
    endsAt: detail.dates.endsAt ?? atHour(show.endsAt),
    description: detail.description ?? show.description,
    priceCents: detail.priceCents,
    priceText: detail.priceText,
  };
}

/** One day of an event's ticket calendar, with the ids of its sessions. */
interface CalendarDay {
  calendarios?: number[] | null;
}

/** One session as the calendar lists it: "2026-12-26T10:00:00-03:00". */
export interface PuntoTicketSession {
  fecha?: string | null;
}

/**
 * The instants an event is actually played, earliest first and without repeats
 * (a session sold in two ticket groups is listed twice).
 *
 * 23:59 is what the site stores for something with no time of its own — a season
 * pass, a membership — so it is read as "no hour given", not as a session.
 */
export function puntoTicketSessionTimes(sessions: PuntoTicketSession[]): Date[] {
  const times = new Set<number>();
  for (const { fecha } of sessions) {
    const at = fecha ? isoToInstant(fecha) : null;
    if (!at) continue;
    const { hour, minute } = santiagoParts(at);
    if (hour === 23 && minute === 59) continue;
    times.add(at.getTime());
  }
  return [...times].sort((a, b) => a - b).map((t) => new Date(t));
}

/**
 * A show placed on its real sessions: it opens on the next one still to come and
 * runs to the last. A run the index says goes on for longer than the sessions
 * read here keeps its own end.
 */
export function puntoTicketWithSessions(
  show: ScrapedShow,
  sessions: Date[],
  now = Date.now()
): ScrapedShow {
  if (sessions.length === 0) return show;
  const next = sessions.find((at) => at.getTime() >= now) ?? sessions[0];
  const last = sessions[sessions.length - 1];
  const runsLonger = show.endsAt != null && show.endsAt > endOfSantiagoDay(last);
  return {
    ...show,
    startsAt: next,
    endsAt: runsLonger ? show.endsAt : last > next ? last : null,
  };
}

/** Every session on sale for an event, from the calendar its buy widget reads. */
async function fetchSessions(eventId: string, now: number): Promise<Date[]> {
  const today = santiagoParts(new Date(now));
  const pad = (n: number) => String(n).padStart(2, '0');
  const range = new URLSearchParams({
    fechaInicio: `${today.year}-${pad(today.month + 1)}-${pad(today.day)}`,
    fechafin: `${today.year + 1}-12-31`,
    eventoID: eventId,
    tipoGroup: 'dd',
  });
  const days = await fetchJson<CalendarDay[]>(
    `${PUNTOTICKET_SESSIONS}/GetFuncionesPorFechas?${range}`,
    { timeoutMs: 12000 }
  );
  const ids = (Array.isArray(days) ? days : [])
    .flatMap((day) => day.calendarios ?? [])
    .slice(0, MAX_SESSIONS);
  if (ids.length === 0) return [];

  const query = new URLSearchParams(ids.map((id) => ['CalendariosID', String(id)]));
  query.set('eventoID', eventId);
  const sessions = await fetchJson<PuntoTicketSession[]>(
    `${PUNTOTICKET_SESSIONS}/GetEventoCalendarios?${query}`,
    { timeoutMs: 12000 }
  );
  return puntoTicketSessionTimes(Array.isArray(sessions) ? sessions : []);
}

export const puntoTicketScraper: TheaterScraper = {
  key: 'puntoticket',
  async fetchShows() {
    const catalog = parsePuntoTicketCatalog(
      await fetchText(PUNTOTICKET_CATALOG, { timeoutMs: 20000 })
    );

    // A national ticketera; this site lists Santiago. See scrapers/region.ts.
    const listings = catalog
      .filter((listing) => isSantiagoRegion(listing.venue))
      .slice(0, MAX_DETAIL_PAGES);
    const now = Date.now();
    const shows = listings.map((listing) => puntoTicketListingToShow(listing, now));

    await mapLimit(
      shows.map((_, index) => index),
      DETAIL_CONCURRENCY,
      async (index) => {
        const { url, eventId } = listings[index];
        let hourKnown = false;
        try {
          const detail = parsePuntoTicketDetail(await fetchText(url, { timeoutMs: 12000 }));
          shows[index] = puntoTicketEnrich(shows[index], detail);
          hourKnown = detail.hour != null;
        } catch {
          // One unreachable event page never costs us the rest of the
          // catalogue; the index card already carries title, venue, date and
          // poster.
        }
        if (hourKnown || !eventId) return;
        try {
          const sessions = await fetchSessions(eventId, now);
          shows[index] = puntoTicketWithSessions(shows[index], sessions, now);
        } catch {
          // No calendar, no hour: the show stays on its day without one.
        }
      }
    );

    return shows;
  },
};
