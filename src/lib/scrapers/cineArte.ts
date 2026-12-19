// ---- Santiago's independent cinemas -----------------------------------------
//
// Four single-screen houses, none of which publishes schema.org events, so the
// generic JSON-LD adapter read zero off each of them:
//
//   Cine Arte Normandie  a hand-written weekly grid: day heading, hour, title
//   El Biógrafo          a weekly card per film, each with its one daily hour
//   Sala Nemesio         a page per film, sessions keyed by `data-date`
//   Sala K               The Events Calendar's REST feed, one event a session
//
// Every row carries the exact hour the venue printed. Where a venue has one
// screen and prints one hour per day, the day-and-hour *is* the session, so it
// is also the row's identity — a corrected typo in a title must not list the
// same screening twice.

import { isoToInstant, santiagoParts, santiagoTime, spanishMonth } from './dates';
import { decodeEntities, htmlText, metaContent } from './html';
import { fetchJson, fetchText, mapLimit } from './http';
import type { ScrapedShow, TheaterScraper } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function isoDay(year: number, month: number, day: number): string {
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function cineShow(show: Omit<ScrapedShow, 'category' | 'categories' | 'currency'>): ScrapedShow {
  return { ...show, category: 'cine', categories: ['cine'], currency: 'CLP' };
}

// ---- Cine Arte Normandie ----------------------------------------------------

const NORMANDIE_URL = 'https://normandie.cl/cartelera/';

const WEEKDAY_INDEX: Record<string, number> = {
  domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6,
};

/**
 * "Jueves 17" names no month. The grid only ever covers the days around today,
 * so the date meant is the one near `now` on which the 17th really is a
 * Thursday — the weekday is the check that keeps a stale grid from being read
 * as next month's.
 */
export function nearbyDate(
  weekday: string,
  dayOfMonth: number,
  now: number
): { year: number; month: number; day: number } | null {
  const wanted = WEEKDAY_INDEX[slugify(weekday)];
  if (wanted == null) return null;
  for (let offset = -6; offset <= 21; offset++) {
    const { year, month, day } = santiagoParts(new Date(now + offset * DAY_MS));
    if (day !== dayOfMonth) continue;
    if (new Date(Date.UTC(year, month, day)).getUTCDay() === wanted) return { year, month, day };
  }
  return null;
}

export function normandieShows(html: string, now = Date.now()): ScrapedShow[] {
  const shows = new Map<string, ScrapedShow>();
  for (const section of html.matchAll(/<section[^>]*>\s*<h5>([\s\S]*?)<\/h5>([\s\S]*?)<\/section>/gi)) {
    const heading = decodeEntities(section[1]).match(/^(\p{L}+)\s+(\d{1,2})$/u);
    if (!heading) continue;
    const date = nearbyDate(heading[1], +heading[2], now);
    if (!date) continue;

    for (const entry of section[2].split(/<hr\s*\/?>/i)) {
      const time = entry.match(/(\d{1,2})[:.](\d{2})\s*hrs/i);
      const film = entry.match(/<strong>([\s\S]*?)<\/strong>/i);
      // "Cerrado: ¡Feliz Navidad!" has a title and no hour: not a screening.
      if (!time || !film) continue;
      const name = decodeEntities(film[1]);
      if (!name) continue;

      // "Alex Doll presenta:<br><strong>Sorpresa</strong> (doblada)" — what is
      // printed around the title belongs to it.
      const before = decodeEntities(entry.slice(entry.indexOf(time[0]) + time[0].length, film.index).replace(/^\.\s*/, ''));
      const after = decodeEntities(entry.slice(film.index! + film[0].length));
      const title = [before, name, after].filter(Boolean).join(' ');

      const startsAt = santiagoTime(date.year, date.month, date.day, +time[1], +time[2]);
      if (startsAt.getTime() < now) continue;
      const id = `normandie:${isoDay(date.year, date.month, date.day)}T${pad(+time[1])}${time[2]}`;
      shows.set(
        id,
        cineShow({
          externalId: id,
          title,
          description: null,
          startsAt,
          endsAt: null,
          venue: 'Cine Arte Normandie',
          priceText: null,
          priceCents: null,
          sourceUrl: NORMANDIE_URL,
          imageUrl: null,
        })
      );
    }
  }
  return [...shows.values()];
}

export const normandieScraper: TheaterScraper = {
  key: 'normandie',
  async fetchShows() {
    return normandieShows(await fetchText(NORMANDIE_URL, { timeoutMs: 25000 }));
  },
};

// ---- El Biógrafo ------------------------------------------------------------

const BIOGRAFO_URL = 'https://elbiografo.cl/';

/**
 * "del 17 al – 23 de Diciembre · 2026" → the days the programme runs. A week
 * that straddles a month end prints its start in the month before.
 */
export function biografoWeek(
  badge: string,
  now = Date.now()
): { year: number; month: number; day: number }[] {
  const m = badge.match(
    /del\s+(\d{1,2})(?:\s+de\s+(\p{L}+))?\s+al\s*[–—-]?\s*(\d{1,2})\s+de\s+(\p{L}+)(?:\s*(?:·|de|,)?\s*(\d{4}))?/iu
  );
  if (!m) return [];
  const endMonth = spanishMonth(m[4]);
  if (endMonth == null) return [];
  const endYear = m[5] ? +m[5] : santiagoParts(new Date(now)).year;
  const end = Date.UTC(endYear, endMonth, +m[3]);

  const startMonth = (m[2] ? spanishMonth(m[2]) : null) ?? endMonth;
  let start = Date.UTC(endYear, startMonth, +m[1]);
  // No start month printed and the start day is the larger: it is last month's.
  if (start > end) start = Date.UTC(endYear, endMonth - 1, +m[1]);
  if (start > end || end - start > 14 * DAY_MS) return [];

  const days: { year: number; month: number; day: number }[] = [];
  for (let t = start; t <= end; t += DAY_MS) {
    const d = new Date(t);
    days.push({ year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate() });
  }
  return days;
}

function classText(html: string, className: string): string | null {
  const m = html.match(new RegExp(`class="${className}"[^>]*>([\\s\\S]*?)</(?:div|p|h\\d|span)>`, 'i'));
  const text = m ? decodeEntities(m[1]) : '';
  return text || null;
}

export function biografoShows(html: string, now = Date.now()): ScrapedShow[] {
  const days = biografoWeek(classText(html, 'week-badge') ?? '', now);
  if (days.length === 0) return [];

  const shows: ScrapedShow[] = [];
  for (const card of html.split(/<div class="movie-card">/i).slice(1)) {
    const title = classText(card, 'movie-title');
    const time = classText(card, 'movie-time')?.match(/(\d{1,2})[:.](\d{2})/);
    if (!title || !time) continue;

    const synopsis = card.match(/<p>([\s\S]*?)<\/p>/i);
    const description = [
      synopsis ? htmlText(synopsis[1]) : null,
      [classText(card, 'movie-meta-bar'), classText(card, 'movie-version')].filter(Boolean).join(' · '),
    ]
      .filter(Boolean)
      .join('\n\n');

    for (const { year, month, day } of days) {
      const startsAt = santiagoTime(year, month, day, +time[1], +time[2]);
      if (startsAt.getTime() < now) continue;
      shows.push(
        cineShow({
          externalId: `biografo:${isoDay(year, month, day)}T${pad(+time[1])}${time[2]}`,
          title,
          description: description || null,
          startsAt,
          endsAt: null,
          venue: 'Cine El Biógrafo',
          priceText: null,
          priceCents: null,
          // The programme lives on the homepage and nowhere else; the query
          // names the film so the link is this listing's own.
          sourceUrl: `${BIOGRAFO_URL}?pelicula=${slugify(title)}#cartelera`,
          imageUrl: card.match(/<img[^>]+src="([^"]+)"/i)?.[1] ?? null,
        })
      );
    }
  }
  return shows;
}

export const biografoScraper: TheaterScraper = {
  key: 'biografo',
  async fetchShows() {
    return biografoShows(await fetchText(BIOGRAFO_URL, { timeoutMs: 25000 }));
  },
};

// ---- Sala Nemesio -----------------------------------------------------------

const NEMESIO_URL = 'https://salanemesio.cl/';

/** The film pages the homepage carousel links, each with its synopsis. */
export function nemesioFilms(html: string): { url: string; synopsis: string | null }[] {
  const films = new Map<string, string | null>();
  const parts = html.split(/data-href="(https:\/\/salanemesio\.cl\/pelicula\/[^"#?]+)"/i);
  for (let i = 1; i < parts.length; i += 2) {
    const url = parts[i].replace(/\/?$/, '/');
    const synopsis = parts[i + 1]?.match(/id="movieSynopsis"[^>]*>([\s\S]*?)<\/p>/i);
    if (!films.get(url)) films.set(url, synopsis ? decodeEntities(synopsis[1]) || null : null);
  }
  return [...films.entries()].map(([url, synopsis]) => ({ url, synopsis }));
}

/** One row per day the film plays: first session to come, through the last. */
export function nemesioShowsFromPage(
  html: string,
  url: string,
  synopsis: string | null = null,
  now = Date.now()
): ScrapedShow[] {
  const title = metaContent(html, 'og:title')?.replace(/\s*\|\s*Sala Nemesio\s*$/i, '').trim();
  if (!title) return [];

  const byDay = new Map<string, { at: Date; label: string; version: string | null }[]>();
  for (const block of html.matchAll(/<div data-date="(\d{2})\/(\d{2})\/(\d{4})">([\s\S]*?)<\/div>/gi)) {
    const day = isoDay(+block[3], +block[2] - 1, +block[1]);
    for (const badge of block[4].matchAll(
      /time-badge-hora">\s*(\d{1,2})[:.](\d{2})\s*<\/span>(?:\s*<span class="time-badge-small">([^<]*)<\/span>)?/gi
    )) {
      const at = santiagoTime(+block[3], +block[2] - 1, +block[1], +badge[1], +badge[2]);
      if (at.getTime() < now) continue;
      const version = decodeEntities(badge[3] ?? '');
      const label = `${pad(+badge[1])}:${badge[2]}${version ? ` ${version}` : ''}`;
      byDay.set(day, [...(byDay.get(day) ?? []), { at, label, version: version || null }]);
    }
  }

  const imageUrl = metaContent(html, 'og:image');
  return [...byDay.entries()].map(([day, sessions]) => {
    sessions.sort((a, b) => a.at.getTime() - b.at.getTime());
    const last = sessions[sessions.length - 1].at;
    const timetable = `Funciones: ${[...new Set(sessions.map((s) => s.label))].join(' · ')}`;
    return cineShow({
      externalId: `${url}#${day}`,
      title,
      description: [synopsis, timetable].filter(Boolean).join('\n\n'),
      startsAt: sessions[0].at,
      endsAt: last.getTime() > sessions[0].at.getTime() ? last : null,
      venue: 'Sala Nemesio',
      priceText: null,
      priceCents: null,
      sourceUrl: url,
      imageUrl,
      // Several sessions on one row: named one by one for the film's map.
      screenings: {
        cinemas: { 'sala-nemesio': { name: 'Sala Nemesio' } },
        sessions: sessions.map((s) => ({ c: 'sala-nemesio', t: s.at.getTime(), f: s.version, u: url })),
      },
    });
  });
}

export const nemesioScraper: TheaterScraper = {
  key: 'nemesio',
  async fetchShows() {
    const films = nemesioFilms(await fetchText(NEMESIO_URL, { timeoutMs: 25000 }));
    const shows: ScrapedShow[] = [];
    let failed = 0;
    await mapLimit(films.slice(0, 40), 4, async (film) => {
      try {
        const page = await fetchText(film.url, { timeoutMs: 25000 });
        shows.push(...nemesioShowsFromPage(page, film.url, film.synopsis));
      } catch {
        failed++;
      }
    });
    if (films.length > 0 && failed === films.length) {
      throw new Error(`none of ${films.length} film page(s) could be read`);
    }
    return shows;
  },
};

// ---- Sala K (Universidad Mayor) ----------------------------------------------

const SALAK_API = 'https://salak.cl/wp-json/tribe/events/v1/events';

interface TribeEvent {
  url?: string;
  title?: string;
  description?: string;
  excerpt?: string;
  start_date?: string;
  end_date?: string;
  cost?: string;
  image?: { url?: string } | false;
}

/** "Sala K / U. Mayor | Minotauro" → "Minotauro"; "Cineclub | X" → "Cineclub: X". */
export function salaKTitle(raw: string): string {
  const [head, ...rest] = decodeEntities(raw).split(/\s*\|\s*/);
  if (rest.length === 0) return head;
  const film = rest.join(' | ');
  return /^sala\s*k\b/i.test(head) ? film : `${head}: ${film}`;
}

export function salaKShows(events: TribeEvent[], now = Date.now()): ScrapedShow[] {
  const shows: ScrapedShow[] = [];
  for (const ev of events) {
    const title = salaKTitle(String(ev.title ?? ''));
    // start_date is the venue's own wall clock ("2026-12-18 17:00:00").
    const startsAt = ev.start_date ? isoToInstant(ev.start_date.replace(' ', 'T')) : null;
    if (!ev.url || !title || !startsAt || startsAt.getTime() < now) continue;
    const free = /gratis|liberad|gratuit/i.test(ev.cost ?? '');
    shows.push(
      cineShow({
        externalId: ev.url,
        title,
        description: htmlText(String(ev.excerpt || ev.description || '')).slice(0, 900) || null,
        startsAt,
        endsAt: null,
        venue: 'Sala K',
        // "Pagado" says only that it is not free, which is no price at all.
        priceText: free ? ev.cost!.trim() : null,
        priceCents: free ? 0 : null,
        sourceUrl: ev.url,
        imageUrl: (ev.image && ev.image.url) || null,
      })
    );
  }
  return shows;
}

export const salaKScraper: TheaterScraper = {
  key: 'salak',
  async fetchShows() {
    const today = new Date().toISOString().slice(0, 10);
    const data = await fetchJson<{ events?: TribeEvent[] }>(
      `${SALAK_API}?per_page=50&start_date=${today}`,
      { timeoutMs: 25000 }
    );
    return salaKShows(Array.isArray(data.events) ? data.events : []);
  },
};
