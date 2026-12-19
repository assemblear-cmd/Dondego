// ---- Cinépolis, Cineplanet and Muvix, by way of Vamos al Cine ---------------
//
// Two of Santiago's three multiplex chains cannot be read at home: Cinépolis
// answers anything that is not a person's browser with a Cloudflare refusal,
// and Cineplanet's programme sits behind a key its site does not hand out. A
// refusal is an answer, so neither is worked around.
//
// vamosalcine.tri.cl is a public directory that prints every chain's sessions
// as plain HTML, a page per zone of the city per day, and whose robots.txt
// allows all of it. Each session there is already a link to the chain's own
// site, which is where a reader is sent to buy. Cinemark is on those pages too
// and is skipped: it is read directly (scrapers/cinemark.ts), in more detail.
//
// As with Cinemark, the unit stored is a film on a day, with the sessions as
// data for the film's map (lib/film.ts).

import { filmKey, programmeDay, type ShowScreenings } from '@/lib/film';
import { santiagoParts, santiagoTime } from './dates';
import { decodeEntities } from './html';
import { fetchText } from './http';
import type { ScrapedShow, TheaterScraper } from './types';

const SITE = 'https://vamosalcine.tri.cl';

/** The directory splits Greater Santiago into these pages. */
export const VAMOS_ZONES = [
  'santiago-centro',
  'santiago-oriente',
  'santiago-poniente-y-norte',
  'santiago-sur',
  'santiago',
];

/** Today and the four days after: as far ahead as the chains publish in full. */
const DAYS_AHEAD = 5;
/** A pause between pages. It is someone's small site; twenty pages need not arrive at once. */
const PAUSE_MS = 400;
const DAY_MS = 24 * 60 * 60 * 1000;

const CHAINS: [RegExp, string][] = [
  [/^cinepolis\b/i, 'Cinépolis'],
  [/^cineplanet\b/i, 'Cineplanet'],
  [/^muvix\b/i, 'Muvix'],
  [/^cine\s*star\b/i, 'Cine Star'],
];

/**
 * The directory lists some cinemas under two names: a "Premium" wing of the
 * same building, and one mall under both of its names. On a map they are one
 * place, so their sessions are filed under one key.
 */
const SAME_CINEMA: Record<string, string> = {
  'cinepolis-mall-plaza-los-dominicos': 'cinepolis-los-dominicos',
};

export interface VamosSession {
  cinema: string;
  cinemaName: string;
  chain: string | null;
  film: string;
  title: string;
  poster: string | null;
  minutes: number | null;
  /** "2D SUB", "Premium · 2D SUB". */
  format: string | null;
  at: Date;
  /** The chain's own page for this cinema and film. */
  url: string | null;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  return m ? decodeEntities(m[1]) : null;
}

function cinemaIdentity(slug: string, printed: string): { key: string; name: string; chain: string | null; premium: boolean } {
  const premium = /-premium$/.test(slug);
  const base = slug.replace(/-premium$/, '');
  const chain = CHAINS.find(([re]) => re.test(printed))?.[1] ?? null;
  const name = printed
    .replace(/\s+Premium$/i, '')
    .replace(/^Cinepolis\b/i, 'Cinépolis')
    // "Muvix Muvix La Fabrica": the chain, then the cinema's own name again.
    .replace(/^(\p{L}+)\s+\1\b/iu, '$1');
  return { key: SAME_CINEMA[base] ?? base, name, chain, premium };
}

/** "2D SP — SUB" → "2D SP SUB". */
function formatLabel(raw: string | null, premium: boolean): string | null {
  const label = (raw ?? '').replace(/\s*[—–-]\s*/g, ' ').replace(/\s+/g, ' ').trim();
  return [premium ? 'Premium' : null, label || null].filter(Boolean).join(' · ') || null;
}

/**
 * One day page → its sessions. `day` is the date in the page's address; the
 * page prints only clock times. A time in the small hours is read as that
 * calendar date's, as the directory sorts it.
 */
export function vamosSessions(html: string, day: string): VamosSession[] {
  const [y, m, d] = day.split('-').map(Number);
  if (!y || !m || !d) return [];
  const sessions: VamosSession[] = [];

  for (const block of html.split(/<section class="cinema-block"/i).slice(1)) {
    const heading = block.match(/<a href="\/cine\/([^"/]+)\/"[^>]*>([^<]+)<\/a>/i);
    if (!heading) continue;
    const printed = decodeEntities(heading[2]);
    if (/^cinemark\b/i.test(printed)) continue;
    const cinema = cinemaIdentity(heading[1], printed);

    for (const movie of block.split(/<div class="movie-block"/i).slice(1)) {
      const film = movie.match(/class="movie-title"[^>]*>\s*<a href="\/pelicula\/([^"/]+)\/"[^>]*>([^<]+)<\/a>/i);
      if (!film) continue;
      const title = decodeEntities(film[2]);
      if (!title) continue;
      const poster = movie.match(/<img\b[^>]*\bsrc="(https:\/\/[^"]+)"/i)?.[1] ?? null;
      const minutes = movie.match(/class="duration"[^>]*>\s*(\d{2,3})\s*min/i)?.[1];

      for (const group of movie.split(/<div class="format-group"/i).slice(1)) {
        const label = group.match(/class="format-label"[^>]*>([^<]+)</i)?.[1] ?? null;
        const format = formatLabel(label ? decodeEntities(label) : null, cinema.premium);
        for (const pill of group.matchAll(/<(?:a|span|button)\b[^>]*\bdata-time="\d{1,2}:\d{2}"[^>]*>/gi)) {
          const time = attr(pill[0], 'data-time')!.split(':').map(Number);
          const at = santiagoTime(y, m - 1, d, time[0], time[1]);
          if (isNaN(at.getTime())) continue;
          sessions.push({
            cinema: cinema.key,
            cinemaName: cinema.name,
            chain: cinema.chain,
            film: film[1],
            title,
            poster: poster ? decodeEntities(poster) : null,
            minutes: minutes ? +minutes : null,
            format,
            at,
            url: attr(pill[0], 'href'),
          });
        }
      }
    }
  }
  return sessions;
}

/**
 * Sessions → one show per film per programme day. Pure: everything this
 * adapter decides is here, and is checked without a network.
 */
export function vamosShows(sessions: VamosSession[], now = Date.now()): ScrapedShow[] {
  const groups = new Map<string, { day: string; sessions: VamosSession[] }>();
  for (const session of sessions) {
    if (session.at.getTime() < now) continue;
    const { day } = programmeDay(session.at.getTime());
    // Two zone pages may spell a film's address differently; its key is what
    // the rest of the site knows it by.
    const key = `${filmKey(session.title) || session.film}:${day}`;
    const group = groups.get(key) ?? { day, sessions: [] };
    groups.set(key, group);
    group.sessions.push(session);
  }

  const shows: ScrapedShow[] = [];
  for (const [key, group] of groups) {
    group.sessions.sort((a, b) => a.at.getTime() - b.at.getTime());
    const first = group.sessions[0];
    const [y, m, d] = group.day.split('-').map(Number);
    const dayEnd = santiagoTime(y, m - 1, d, 23, 59);
    const lastAt = group.sessions[group.sessions.length - 1].at;
    const last = lastAt.getTime() > dayEnd.getTime() ? dayEnd : lastAt;

    const screenings: ShowScreenings = { cinemas: {}, sessions: [] };
    const seen = new Set<string>();
    const timetable = new Map<string, Map<string, string[]>>();
    for (const s of group.sessions) {
      screenings.cinemas[s.cinema] ??= { name: s.cinemaName, chain: s.chain };
      const id = `${s.cinema}|${s.at.getTime()}|${s.format ?? ''}`;
      if (seen.has(id)) continue;
      seen.add(id);
      screenings.sessions.push({ c: s.cinema, t: s.at.getTime(), f: s.format, u: s.url });

      const { hour, minute } = santiagoParts(s.at);
      const formats = timetable.get(s.cinemaName) ?? new Map<string, string[]>();
      timetable.set(s.cinemaName, formats);
      const label = s.format ?? 'Función';
      formats.set(label, [...(formats.get(label) ?? []), `${pad(hour)}:${pad(minute)}`]);
    }

    const blocks = [...timetable.entries()].map(([cinema, formats]) =>
      [cinema, ...[...formats.entries()].map(([format, times]) => `${format}: ${times.join(' · ')}`)].join('\n')
    );
    const chains = [...new Set(group.sessions.map((s) => s.chain).filter(Boolean))];
    const cinemas = Object.values(screenings.cinemas);

    shows.push({
      externalId: `vamosalcine:${key}`,
      title: first.title,
      description: [
        `Funciones del ${d} de ${MONTHS[m - 1]} en ${chains.join(', ') || 'cines de Santiago'}.`,
        ...blocks,
        ...(first.minutes ? [`${first.minutes} min`] : []),
      ].join('\n\n'),
      startsAt: first.at,
      endsAt: last.getTime() > first.at.getTime() ? last : null,
      // A source that is a platform has its venue read as the place itself
      // (lib/places.ts). One cinema is a place; twenty-six are not, and the
      // film's map names them.
      venue: cinemas.length === 1 ? cinemas[0].name : null,
      category: 'cine',
      categories: ['cine'],
      priceText: null,
      priceCents: null,
      currency: 'CLP',
      sourceUrl: `${SITE}/pelicula/${first.film}/`,
      imageUrl: group.sessions.find((s) => s.poster)?.poster ?? null,
      screenings,
    });
  }

  return shows.sort(
    (a, b) => a.startsAt!.getTime() - b.startsAt!.getTime() || a.title.localeCompare(b.title)
  );
}

const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

export const vamosAlCineScraper: TheaterScraper = {
  key: 'vamosalcine',
  async fetchShows() {
    const today = Date.now();
    const sessions: VamosSession[] = [];
    let read = 0;
    let failed = 0;
    for (let offset = 0; offset < DAYS_AHEAD; offset++) {
      const { year, month, day } = santiagoParts(new Date(today + offset * DAY_MS));
      const date = `${year}-${pad(month + 1)}-${pad(day)}`;
      for (const zone of VAMOS_ZONES) {
        try {
          const html = await fetchText(`${SITE}/cartelera/${zone}/${date}/`, { timeoutMs: 30000 });
          sessions.push(...vamosSessions(html, date));
          read++;
        } catch {
          failed++;
        }
        await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      }
    }
    if (read === 0) throw new Error(`none of ${failed} programme page(s) could be read`);
    return vamosShows(sessions);
  },
};
