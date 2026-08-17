import { amountToMinorUnits } from '@/lib/money';

import { parseSpanishDateRange, santiagoTime, type DateRange } from './dates';
import { absoluteUrl, decodeEntities, metaContent, parseClpAmount, stripTags } from './html';
import { fetchText, mapLimit } from './http';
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
// state neither — those keep what the index said.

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

// The hour to assume when a source gives a day but no time. Matches what the
// venue adapters do for the same case.
const DEFAULT_HOUR = 19;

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
  hour: { hour: number; minute: number } | null;
  priceCents: number | null;
  priceText: string | null;
  description: string | null;
}

/** "19-08-2026 al 28-10-2026" → the run it stands for, at the given time. */
function parseDdMmYyyy(text: string, hour: number, minute: number): DateRange {
  const days: number[] = [];
  for (const m of text.matchAll(/(\d{2})-(\d{2})-(\d{4})/g)) {
    const t = santiagoTime(+m[3], +m[2] - 1, +m[1], hour, minute).getTime();
    if (!isNaN(t)) days.push(t);
  }
  if (days.length === 0) return { startsAt: null, endsAt: null };
  days.sort((a, b) => a - b);
  return {
    startsAt: new Date(days[0]),
    endsAt: days.length > 1 ? new Date(days[days.length - 1]) : null,
  };
}

/** The showtime a page prints — "19:30 Hrs.", "a las 21:00 hrs". */
function parseHour(text: string): { hour: number; minute: number } | null {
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
    ? parseDdMmYyyy(dateStamp, hour?.hour ?? DEFAULT_HOUR, hour?.minute ?? 0)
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
  const dates = parseSpanishDateRange(listing.dateText ?? '', { hour: DEFAULT_HOUR, now });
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
  const withHour =
    detail.hour && show.startsAt
      ? new Date(
          show.startsAt.getTime() +
            (detail.hour.hour - DEFAULT_HOUR) * 3600_000 +
            detail.hour.minute * 60_000
        )
      : show.startsAt ?? null;

  return {
    ...show,
    startsAt: detail.dates.startsAt ?? withHour,
    endsAt: detail.dates.endsAt ?? show.endsAt,
    description: detail.description ?? show.description,
    priceCents: detail.priceCents,
    priceText: detail.priceText,
  };
}

export const puntoTicketScraper: TheaterScraper = {
  key: 'puntoticket',
  async fetchShows() {
    const catalog = parsePuntoTicketCatalog(
      await fetchText(PUNTOTICKET_CATALOG, { timeoutMs: 20000 })
    );

    // A national ticketera; this site lists Santiago. See scrapers/region.ts.
    const shows = catalog
      .filter((listing) => isSantiagoRegion(listing.venue))
      .slice(0, MAX_DETAIL_PAGES)
      .map((listing) => puntoTicketListingToShow(listing));

    await mapLimit(
      shows.map((_, index) => index),
      DETAIL_CONCURRENCY,
      async (index) => {
        const show = shows[index];
        if (!show.sourceUrl) return;
        try {
          const detail = parsePuntoTicketDetail(
            await fetchText(show.sourceUrl, { timeoutMs: 12000 })
          );
          shows[index] = puntoTicketEnrich(show, detail);
        } catch {
          // One unreachable event page never costs us the rest of the
          // catalogue; the index card already carries title, venue, date and
          // poster.
        }
      }
    );

    return shows;
  },
};
