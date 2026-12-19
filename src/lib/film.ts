import { CINEMAS, type CinemaInfo } from '@/lib/cinemas';
import { isAggregator, placeOf } from '@/lib/places';
import { santiagoParts } from '@/lib/scrapers/dates';

// One film, every cinema showing it.
//
// A film reaches the catalogue many times over: once per day from each
// multiplex chain, once per screening from each single-screen house. A reader
// does not care which of those rows they opened — they want to know where the
// film is on near them and at what time. This module is what folds the rows
// back into that answer:
//
//   filmKey()       the title reduced to what every cinema agrees on
//   ShowScreenings  what a scraper stores on a row: its sessions, by cinema
//   filmDays()      all of a film's rows → day → cinema → sessions
//
// Nothing here touches the database or the network, so the whole of the
// grouping is checked by unit tests.

/** Where a session is, as far as the source that listed it said. */
export interface ScreeningCinema {
  name: string;
  /** "Cinemark", "Cinépolis"… null for an independent house. */
  chain?: string | null;
  address?: string | null;
  comuna?: string | null;
  lat?: number | null;
  lng?: number | null;
  /** The cinema's own page. */
  url?: string | null;
}

/** One session. Short keys: a film-day at a chain holds a hundred of these. */
export interface ScreeningSession {
  /** Key into `cinemas`. */
  c: string;
  /** The instant it starts, epoch milliseconds. */
  t: number;
  /** "2D DOB", "IMAX SUB"… */
  f?: string | null;
  /** Where this very session is sold, when the source has such an address. */
  u?: string | null;
}

/** What a film row stores in `Show.screenings`. */
export interface ShowScreenings {
  cinemas: Record<string, ScreeningCinema>;
  sessions: ScreeningSession[];
}

// What a cinema appends to a title to say which copy it is showing. None of it
// is the film's name, and each chain writes it differently.
const VERSION_WORDS =
  /\b(2d|3d|4dx|imax|xd|d-?box|screenx|prime|premium|doblad[ao]|subtitulad[ao]|subt?|dob|esp|cast|vose?|re-?estreno|preventa|pre-?venta|estreno)\b/g;

const NUMBERS: Record<string, number> = {
  dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  ii: 2, iii: 3, iv: 4, vi: 6, vii: 7, viii: 8, ix: 9,
};
const NUMBER_WORDS = new RegExp(`\\b(${Object.keys(NUMBERS).join('|')})\\b`, 'g');

/**
 * The film a title names, as a key two cinemas' spellings share: "AVATAR:
 * FUEGO Y CENIZAS (DOB) 3D" and "Avatar: Fuego y Cenizas" are one film.
 * Empty when nothing of the title survives.
 */
export function filmKey(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(VERSION_WORDS, ' ')
    // "Duna: Parte Tres", "Duna: Parte 3" and "Duna: Parte III" are one film.
    .replace(NUMBER_WORDS, (word) => String(NUMBERS[word]))
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function text(value: unknown, max = 200): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function coordinate(value: unknown, limit: number): number | null {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && n !== 0 && Math.abs(n) <= limit ? n : null;
}

/** A link a reader can be sent to: http(s) only, whatever the source stored. */
export function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * `Show.screenings` as stored, checked field by field. It is JSON written by a
 * scraper from a third party's feed, so nothing in it is taken on trust: a
 * malformed entry is dropped, never rendered.
 */
export function readScreenings(raw: unknown): ShowScreenings | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { cinemas, sessions } = raw as { cinemas?: unknown; sessions?: unknown };
  if (!cinemas || typeof cinemas !== 'object' || !Array.isArray(sessions)) return null;

  const cleanCinemas: Record<string, ScreeningCinema> = {};
  for (const [key, value] of Object.entries(cinemas as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const cinema = value as Record<string, unknown>;
    const name = text(cinema.name);
    if (!name) continue;
    cleanCinemas[key] = {
      name,
      chain: text(cinema.chain, 60),
      address: text(cinema.address),
      comuna: text(cinema.comuna, 60),
      lat: coordinate(cinema.lat, 90),
      lng: coordinate(cinema.lng, 180),
      url: safeHttpUrl(cinema.url),
    };
  }

  const cleanSessions: ScreeningSession[] = [];
  for (const value of sessions) {
    if (!value || typeof value !== 'object') continue;
    const session = value as Record<string, unknown>;
    if (typeof session.c !== 'string' || !cleanCinemas[session.c]) continue;
    if (typeof session.t !== 'number' || !Number.isFinite(session.t)) continue;
    cleanSessions.push({
      c: session.c,
      t: session.t,
      f: text(session.f, 40),
      u: safeHttpUrl(session.u),
    });
  }
  return cleanSessions.length > 0 ? { cinemas: cleanCinemas, sessions: cleanSessions } : null;
}

/** A film row as the grouping needs it. */
export interface FilmRow {
  id: string;
  title: string;
  startsAt: Date | null;
  sourceUrl: string | null;
  venue: string | null;
  screenings: unknown;
  theater: { name: string; slug: string; website?: string | null; categories?: string[] };
}

export interface FilmSession {
  /** Epoch milliseconds. */
  at: number;
  /** Santiago wall clock, "20:30". */
  time: string;
  format: string | null;
  /** Where to buy: the session's own page, else the film's page at the cinema. */
  url: string | null;
}

export interface FilmCinema {
  key: string;
  name: string;
  chain: string | null;
  address: string | null;
  comuna: string | null;
  lat: number | null;
  lng: number | null;
  url: string | null;
  sessions: FilmSession[];
}

export interface FilmDay {
  /** The programme day, "2026-12-19". */
  day: string;
  cinemas: FilmCinema[];
}

/** Sessions that start before this hour belong to the evening before. */
const PROGRAMME_DAY_STARTS_AT_HOUR = 5;
/** A session that began this recently can still be walked into. */
const STARTED_GRACE_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** The programme day an instant belongs to, and its Santiago clock reading. */
export function programmeDay(at: number): { day: string; time: string } {
  const clock = santiagoParts(new Date(at));
  const late = clock.hour < PROGRAMME_DAY_STARTS_AT_HOUR;
  const dayOf = late ? santiagoParts(new Date(at - DAY_MS)) : clock;
  return {
    day: `${dayOf.year}-${pad(dayOf.month + 1)}-${pad(dayOf.day)}`,
    time: `${pad(clock.hour)}:${pad(clock.minute)}`,
  };
}

function withRegistry(key: string, cinema: ScreeningCinema, registry: Record<string, CinemaInfo>): Omit<FilmCinema, 'sessions'> {
  // The source's own word first; the registry fills in what it left out —
  // above all the coordinates, which few programme pages print.
  const known = registry[key];
  return {
    key,
    // A cinema's name is the one spelling the registry is better at: the
    // directory writes "Cinepolis Arauco Maipu".
    name: known?.name || cinema.name || key,
    chain: cinema.chain ?? known?.chain ?? null,
    address: cinema.address ?? known?.address ?? null,
    comuna: cinema.comuna ?? known?.comuna ?? null,
    lat: cinema.lat ?? known?.lat ?? null,
    lng: cinema.lng ?? known?.lng ?? null,
    url: cinema.url ?? known?.url ?? null,
  };
}

/**
 * A row that stores no sessions is itself one: a single-screen house lists a
 * screening per row, and the row's start is the session.
 */
function ownScreening(row: FilmRow): ShowScreenings | null {
  if (!row.startsAt) return null;
  const direct = !isAggregator(row.theater.categories);
  const place = placeOf({ venue: row.venue, theater: row.theater });
  if (!place) return null;
  return {
    cinemas: {
      [place.slug]: {
        name: place.name,
        comuna: place.comuna,
        url: direct ? row.theater.website ?? null : null,
      },
    },
    sessions: [{ c: place.slug, t: row.startsAt.getTime(), u: row.sourceUrl }],
  };
}

/**
 * Every session of a film still to come, by programme day and cinema.
 *
 * `rows` are all the listings sharing a film key. The same session listed
 * twice — by a cinema and by the ticketing site selling it — is kept once.
 * Cinemas keep the order the sources listed them in; days and sessions are in
 * time order.
 */
export function filmDays(
  rows: readonly FilmRow[],
  now: number,
  registry: Record<string, CinemaInfo> = CINEMAS
): FilmDay[] {
  const days = new Map<string, Map<string, FilmCinema>>();

  for (const row of rows) {
    const screenings = readScreenings(row.screenings) ?? ownScreening(row);
    if (!screenings) continue;
    const fallbackUrl = safeHttpUrl(row.sourceUrl);

    for (const session of screenings.sessions) {
      if (session.t < now - STARTED_GRACE_MS) continue;
      const { day, time } = programmeDay(session.t);
      const cinemas = days.get(day) ?? new Map<string, FilmCinema>();
      days.set(day, cinemas);

      let cinema = cinemas.get(session.c);
      if (!cinema) {
        cinema = { ...withRegistry(session.c, screenings.cinemas[session.c], registry), sessions: [] };
        cinemas.set(session.c, cinema);
      }
      const format = session.f ?? null;
      if (cinema.sessions.some((s) => s.at === session.t && s.format === format)) continue;
      cinema.sessions.push({ at: session.t, time, format, url: session.u ?? fallbackUrl });
    }
  }

  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, cinemas]) => ({
      day,
      cinemas: [...cinemas.values()].map((cinema) => ({
        ...cinema,
        sessions: cinema.sessions.sort((a, b) => a.at - b.at),
      })),
    }));
}

/** Whether there is anything to put on a map: a cinema we know the place of. */
export function hasMappableCinema(days: readonly FilmDay[]): boolean {
  return days.some((day) => day.cinemas.some((cinema) => cinema.lat != null && cinema.lng != null));
}

/**
 * The sources that store a film as one row per day covering many cinemas, in
 * the order their row is preferred: the chain read directly first, the
 * directory after it. A single-screen house is not here — its row is one
 * screening at one address, which is a listing of its own.
 */
export const FILM_DAY_SOURCES: readonly string[] = ['cinemark-chile', 'vamos-al-cine'];

/**
 * One tile for a film on a day.
 *
 * A film at several chains is stored once per source, so a day's listing
 * showed the same poster twice. The film's page already answers for every
 * cinema (filmDays), whichever row opens it, so a listing keeps one: the
 * preferred source's. Order is otherwise untouched, and anything that is not
 * a film-day row passes straight through.
 */
export function oneTilePerFilm<
  T extends { filmKey?: string | null; startsAt: Date | null; theater: { slug?: string | null } },
>(rows: readonly T[]): T[] {
  const rank = (row: T) => FILM_DAY_SOURCES.indexOf(row.theater.slug ?? '');
  const best = new Map<string, T>();
  const keyOf = (row: T) =>
    row.filmKey && row.startsAt && rank(row) >= 0
      ? `${row.filmKey}|${programmeDay(row.startsAt.getTime()).day}`
      : null;

  for (const row of rows) {
    const key = keyOf(row);
    if (!key) continue;
    const held = best.get(key);
    if (!held || rank(row) < rank(held)) best.set(key, row);
  }
  return rows.filter((row) => {
    const key = keyOf(row);
    return !key || best.get(key) === row;
  });
}
