// ---- Cinemark Chile (cinemark.cl) -------------------------------------------
//
// The cinema category held two films a day because no multiplex was being read
// at all: cinemark.cl is a client-rendered app, so the generic JSON-LD adapter
// saw a list of `Movie` nodes (no dates, no times) and stored nothing.
//
// The app itself reads three open JSON endpoints, and so does this adapter:
//
//   /cinema/theaters   every cinema in the country, with its city
//   /cinema/movies     the films, with slug, poster, runtime and rating
//   /cinema/showtimes  ?theater=512,2300,…  every session at those cinemas
//
// One film plays a dozen times a day at each of nine Santiago cinemas, so a row
// per session would bury the calendar under hundreds of identical posters. The
// unit stored is therefore *a film on a day*: it starts at the day's first
// session still to come, ends at the last, and its description carries the full
// timetable, cinema by cinema.

import { santiagoParts, santiagoTime } from './dates';
import { fetchJson } from './http';
import type { ShowScreenings } from '@/lib/film';
import type { ScrapedShow, TheaterScraper } from './types';

const CINEMARK_API = 'https://bff.cinemark.cl/api';
const CINEMARK_SITE = 'https://www.cinemark.cl';

/** The app sends this on every call; without it the BFF answers for no country. */
const HEADERS = { country: 'CL' };

export interface CinemarkTheater {
  id: number | string;
  name: string;
  slug?: string | null;
  city?: string | null;
  address?: string | null;
  /** Decimal degrees, as strings: "-33.3906". */
  latitude?: string | number | null;
  longitude?: string | number | null;
}

export interface CinemarkMovie {
  corporateId: string;
  slug?: string | null;
  title?: string | null;
  runTime?: number | null;
  posterUrl?: string | null;
  rating?: string | null;
}

export interface CinemarkSession {
  corporateId: string;
  movieName: string;
  theaterId: string;
  /** Santiago wall clock, despite the trailing Z: "2026-12-18T20:00:00.000Z". */
  sessionDateTime: string;
  /** The programme day. A 00:10 session belongs to the evening before. */
  sessionDisplayDate: string;
  sessionFormat?: string | null;
  language?: { name?: string | null } | null;
}

const RATINGS: Record<string, string> = {
  TE: 'Todo espectador',
  'TE+7': 'Todo espectador (recomendación +7)',
  MA14: 'Mayores de 14 años',
  MA18: 'Mayores de 18 años',
};

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

const SMALL_WORDS = new Set([
  'a', 'al', 'con', 'de', 'del', 'e', 'el', 'en', 'la', 'las', 'los', 'o', 'para', 'por', 'sin',
  'un', 'una', 'y',
  'and', 'in', 'of', 'on', 'the', 'to',
]);

/**
 * "AVENGERS: DOOMSDAY" → "Avengers: Doomsday". Cinemark shouts every title;
 * the rest of the site does not. Acronyms and numerals — words with no vowel,
 * or with a digit — are left as printed ("BTS", "3D", "XXL").
 */
export function cinemarkTitle(raw: string): string {
  const title = raw.replace(/\s+/g, ' ').trim();
  // Only a title that is actually in capitals needs the treatment.
  if (title !== title.toUpperCase()) return title;
  let startOfPhrase = true;
  return title
    .split(' ')
    .map((word) => {
      const first = startOfPhrase;
      startOfPhrase = /[:.!?–-]$/.test(word);
      if (/\d/.test(word) || !/[AEIOUÁÉÍÓÚÜ]/.test(word)) return word;
      if (/^[IVX]+$/.test(word) && word.length > 1) return word;
      const lower = word.toLowerCase();
      if (!first && SMALL_WORDS.has(lower)) return lower;
      // The first *letter*, so "'ARIRANG'" and "¡HOLA!" keep their punctuation —
      // and of each hyphenated half, so "SPIDER-MAN" is not "Spider-man".
      return lower.replace(/(^|-)(\P{L}*)(\p{L})/gu, (_m, sep, lead, letter) => sep + lead + letter.toUpperCase());
    })
    .join(' ');
}

/** The session's instant: the API's Z is decoration, the reading is Santiago's. */
export function cinemarkInstant(sessionDateTime: string): Date | null {
  const m = sessionDateTime.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const d = santiagoTime(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return isNaN(d.getTime()) ? null : d;
}

function isInSantiago(theater: CinemarkTheater): boolean {
  return (theater.city ?? '').trim().toLowerCase() === 'santiago';
}

function clock(d: Date): string {
  const { hour, minute } = santiagoParts(d);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function dayLabel(displayDate: string): string {
  const [y, m, d] = displayDate.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAYS[weekday]} ${d} de ${MONTHS[m - 1]}`;
}

interface DaySession {
  at: Date;
  theaterId: string;
  variant: string;
}

/**
 * Sessions → one show per film per programme day. Pure, so the grouping — the
 * whole of what this adapter decides — is checked without a network.
 */
export function cinemarkShows(
  theaters: CinemarkTheater[],
  movies: CinemarkMovie[],
  sessions: CinemarkSession[],
  now = Date.now()
): ScrapedShow[] {
  const theaterById = new Map(theaters.map((t) => [String(t.id), t]));
  const movieById = new Map(movies.map((m) => [String(m.corporateId), m]));

  const groups = new Map<string, { name: string; corporateId: string; day: string; sessions: DaySession[] }>();
  for (const session of sessions) {
    if (!theaterById.has(String(session.theaterId))) continue;
    const at = cinemarkInstant(session.sessionDateTime ?? '');
    const day = session.sessionDisplayDate;
    // A session already under way is no longer something to go to.
    if (!at || at.getTime() < now || !/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) continue;
    const key = `${session.corporateId}:${day}`;
    let group = groups.get(key);
    if (!group) {
      group = { name: session.movieName, corporateId: String(session.corporateId), day, sessions: [] };
      groups.set(key, group);
    }
    const variant = [session.sessionFormat, session.language?.name].filter(Boolean).join(' ');
    group.sessions.push({ at, theaterId: String(session.theaterId), variant: variant || 'Función' });
  }

  const shows: ScrapedShow[] = [];
  for (const group of groups.values()) {
    group.sessions.sort((a, b) => a.at.getTime() - b.at.getTime());
    const movie = movieById.get(group.corporateId);
    const first = group.sessions[0].at;
    // A 00:10 session belongs to this programme day but falls on the next
    // calendar one; an end past midnight would list tonight's row under
    // tomorrow as well, beside tomorrow's own.
    const [y, m, d] = group.day.split('-').map(Number);
    const dayEnd = santiagoTime(y, m - 1, d, 23, 59);
    const lastSession = group.sessions[group.sessions.length - 1].at;
    const last = lastSession.getTime() > dayEnd.getTime() ? dayEnd : lastSession;

    // Cinema → variant → times, in the order the cinemas were listed.
    const byTheater = new Map<string, Map<string, string[]>>();
    for (const s of group.sessions) {
      const variants = byTheater.get(s.theaterId) ?? new Map<string, string[]>();
      byTheater.set(s.theaterId, variants);
      const times = variants.get(s.variant) ?? [];
      variants.set(s.variant, times);
      const time = clock(s.at);
      if (!times.includes(time)) times.push(time);
    }

    const blocks: string[] = [];
    for (const theater of theaters) {
      const variants = byTheater.get(String(theater.id));
      if (!variants) continue;
      const lines = [...variants.entries()].map(([variant, times]) => `${variant}: ${times.join(' · ')}`);
      const heading = theater.address ? `${theater.name} — ${theater.address}` : theater.name;
      blocks.push([heading, ...lines].join('\n'));
    }

    const facts = [
      movie?.runTime ? `${movie.runTime} min` : null,
      movie?.rating ? RATINGS[movie.rating] ?? null : null,
    ].filter(Boolean);

    const cinemas = [...byTheater.keys()].map((id) => theaterById.get(id)!);

    // The same timetable as data, for the film's map (lib/film.ts). Cinemark
    // keeps the chosen session in the browser, not in an address, so every
    // session is sold from the film's own page.
    const screenings: ShowScreenings = { cinemas: {}, sessions: [] };
    for (const theater of theaters) {
      if (!byTheater.has(String(theater.id))) continue;
      screenings.cinemas[`cinemark:${theater.id}`] = {
        name: theater.name,
        chain: 'Cinemark',
        address: theater.address ?? null,
        lat: Number(theater.latitude) || null,
        lng: Number(theater.longitude) || null,
        url: theater.slug ? `${CINEMARK_SITE}/cartelera/${theater.slug}` : null,
      };
    }
    for (const s of group.sessions) {
      screenings.sessions.push({ c: `cinemark:${s.theaterId}`, t: s.at.getTime(), f: s.variant });
    }
    const venue =
      cinemas.length === 1 ? cinemas[0].name : `Cinemark · ${cinemas.length} cines en Santiago`;

    shows.push({
      externalId: `cinemark:${group.corporateId}:${group.day}`,
      title: cinemarkTitle(movie?.title || group.name),
      description: [
        `Funciones del ${dayLabel(group.day)} en Cinemark.`,
        ...blocks,
        ...(facts.length ? [facts.join(' · ')] : []),
      ].join('\n\n'),
      startsAt: first,
      // The last session's start: once it has begun there is nothing left to
      // catch today, and the row should leave the day's listing with it.
      endsAt: last.getTime() > first.getTime() ? last : null,
      venue,
      category: 'cine',
      categories: ['cine'],
      priceText: null,
      priceCents: null,
      currency: 'CLP',
      sourceUrl: movie?.slug ? `${CINEMARK_SITE}/pelicula/${movie.slug}` : `${CINEMARK_SITE}/cartelera`,
      imageUrl: movie?.posterUrl ?? null,
      screenings,
    });
  }

  return shows.sort(
    (a, b) => a.startsAt!.getTime() - b.startsAt!.getTime() || a.title.localeCompare(b.title)
  );
}

export const cinemarkScraper: TheaterScraper = {
  key: 'cinemark',
  async fetchShows() {
    const options = { headers: HEADERS, timeoutMs: 30000 };
    const [theaters, movies] = await Promise.all([
      fetchJson<{ data?: CinemarkTheater[] }>(`${CINEMARK_API}/cinema/theaters`, options),
      // The film list only dresses the rows (slug, poster, runtime); a session
      // feed without it is still a timetable worth storing.
      fetchJson<{ data?: CinemarkMovie[] }>(`${CINEMARK_API}/cinema/movies`, options).catch(
        () => ({ data: [] as CinemarkMovie[] })
      ),
    ]);

    const santiago = (theaters.data ?? []).filter(isInSantiago);
    if (santiago.length === 0) throw new Error('Cinemark listed no cinema in Santiago');

    const ids = santiago.map((t) => t.id).join(',');
    const sessions = await fetchJson<{ data?: CinemarkSession[] }>(
      `${CINEMARK_API}/cinema/showtimes?theater=${ids}`,
      { headers: HEADERS, timeoutMs: 45000 }
    );

    return cinemarkShows(santiago, movies.data ?? [], sessions.data ?? []);
  },
};
