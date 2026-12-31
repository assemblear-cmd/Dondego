import { addDaysToKey, santiagoDateKey, santiagoMidnight } from '@/lib/weekend';

// New Year's Eve as the site sees it: one night that two calendar days share.
//
// The calendar files a party under the day it starts, so the same night is cut
// in two: the dinners are on the 31st, and the clubs that open at 00:30 are on
// the 1st, next to things that have nothing to do with New Year's Eve. This is
// the rule that puts the night back together, for the poster on the homepage
// and the page it opens. Pure, so the whole of it is tested without a database.

export const NEW_YEAR_PATH = '/ano-nuevo';

/** Where the art of the page lives: the poster, and the stand-in covers. */
export const NEW_YEAR_ART = '/images/ano-nuevo';

const HOUR_MS = 60 * 60 * 1000;
/** The night opens with the first dinners and closes with the last afters. */
const OPENS_AT_HOUR = 18;
const CLOSES_AT_HOUR = 12;
/** The homepage starts asking the question in mid-December. */
const SEASON_OPENS = '12-15';
/** Fewer events than this is not a page worth a poster on the homepage. */
export const NEW_YEAR_POSTER_MIN = 6;

export type NewYearNight = {
  /** The 31st, as a Santiago day key. */
  eveKey: string;
  /** The year being received. */
  year: number;
  /** 31 December, 18:00 in Santiago. */
  start: Date;
  /** 1 January, 12:00 in Santiago. Nothing past it is part of the night. */
  end: Date;
};

function nightOfEve(eveYear: number): NewYearNight {
  const eveKey = `${eveYear}-12-31`;
  return {
    eveKey,
    year: eveYear + 1,
    start: new Date(santiagoMidnight(eveKey).getTime() + OPENS_AT_HOUR * HOUR_MS),
    end: new Date(
      santiagoMidnight(addDaysToKey(eveKey, 1)).getTime() + CLOSES_AT_HOUR * HOUR_MS
    ),
  };
}

/** The night under way, or the next one to come. */
export function newYearNight(now: Date): NewYearNight {
  const year = Number(santiagoDateKey(now).slice(0, 4));
  // Until noon on the 1st it is still last night's.
  const last = nightOfEve(year - 1);
  return now < last.end ? last : nightOfEve(year);
}

/** Whether the homepage should be asking where to go for New Year. */
export function isNewYearSeason(now: Date): boolean {
  const { eveKey, end } = newYearNight(now);
  return santiagoDateKey(now) >= `${eveKey.slice(0, 4)}-${SEASON_OPENS}` && now < end;
}

type NightShow = {
  title: string;
  sourceUrl?: string | null;
  startsAt: Date | null;
  endsAt?: Date | null;
  venue?: string | null;
  categories: readonly string[];
};

/** The kinds of outing someone means by "where do we go tonight". */
const NIGHT_OUT: readonly string[] = [
  'concierto',
  'festival',
  'fiesta-y-vida-nocturna',
  'gastronomia',
  'comedia',
];

/**
 * Real parties with nothing left to buy (checked 31 December 2026). They keep
 * their listing; a page answering "where can we still go" is not for them.
 */
const SOLD_OUT: readonly string[] = ['https://ticketplus.cl/events/ALTITUD-2027'];

/** Longer than this it is a season, an exhibition or a pass, not a night. */
const LONGEST_NIGHT_MS = 36 * HOUR_MS;

function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9@]+/g, ' ')
    .trim();
}

function namesNewYear(title: string): boolean {
  return /\b(ano nuevo|new years?|nochevieja|nye)\b/.test(fold(title));
}

/**
 * Whether a listing is something to do that night.
 *
 * Being on the 31st is not enough. A football season ticket is stamped with the
 * last day of the year, an exhibition covers it, and a listing that printed only
 * "1 de enero" sits on that day's midnight while meaning its evening. So the
 * hour has to fall inside the night, the event has to be a night out or name
 * the New Year, and a bare date counts only for the 31st, or for the 1st when
 * the title says it is a New Year party.
 */
export function isNewYearEvent(show: NightShow, night: NewYearNight): boolean {
  const { startsAt, endsAt } = show;
  if (!startsAt || startsAt >= night.end) return false;
  if (show.sourceUrl && SOLD_OUT.includes(show.sourceUrl)) return false;
  if (endsAt && endsAt.getTime() - startsAt.getTime() > LONGEST_NIGHT_MS) return false;

  const named = namesNewYear(show.title);
  if (!named && !show.categories.some((category) => NIGHT_OUT.includes(category))) return false;

  // The 31st with no hour printed.
  if (startsAt.getTime() === santiagoMidnight(night.eveKey).getTime()) return true;
  if (startsAt < night.start) return false;
  // The 1st with no hour printed.
  const newYearsDay = santiagoMidnight(addDaysToKey(night.eveKey, 1)).getTime();
  return startsAt.getTime() !== newYearsDay || named;
}

/**
 * One tile per event. Two addresses of the same listing agree on title and
 * venue; an index of concerts files "Anyma @ Espacio Riesco" beside the
 * ticketing page's "Anyma". The first of each wins, so pass the row the source
 * confirmed last first, and the index's spelling only stands when nobody
 * else has the event.
 */
export function distinctNewYearEvents<T extends NightShow>(shows: readonly T[]): T[] {
  const billing = (show: T) => {
    const [act, place] = show.title.split(/\s+@\s+/);
    return place ? fold(act) : null;
  };
  const kept: T[] = [];
  const seen = new Set<string>();
  for (const show of shows.filter((candidate) => billing(candidate) === null)) {
    const key = `${fold(show.title)}|${fold(show.venue ?? '')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(show);
  }
  for (const show of shows) {
    const act = billing(show);
    if (act === null) continue;
    if (kept.some((other) => (billing(other) ?? fold(other.title)) === act)) continue;
    kept.push(show);
  }
  return kept;
}

/** How many versions of each stand-in cover there are in NEW_YEAR_ART. */
const COVER_VERSIONS = {
  fuegos: 1,
  terraza: 3,
  cena: 3,
  mesa: 3,
  brindis: 3,
  concierto: 3,
  fiesta: 3,
};
type CoverKind = keyof typeof COVER_VERSIONS;

/** The drawings that suit an event; several of a kind take turns with them. */
function coverKinds(show: NightShow): readonly CoverKind[] {
  const words = fold(`${show.title} ${show.venue ?? ''}`);
  if (/\btorre entel\b/.test(words)) return ['fuegos'];
  if (/\b(rooftop|terraza|azotea)\b/.test(words)) return ['terraza'];
  const party = show.categories.includes('fiesta-y-vida-nocturna');
  if (show.categories.includes('gastronomia')) {
    return party ? ['brindis', 'terraza', 'cena'] : ['mesa', 'cena'];
  }
  if (show.categories.includes('concierto') || show.categories.includes('festival')) {
    return ['concierto'];
  }
  return ['fiesta', 'brindis', 'concierto'];
}

/**
 * Gives the night's events that reached us without a poster one of the page's
 * own drawings, picked by what the event is. Everything else is returned as it
 * came, so any listing can be passed through it.
 */
export function withNewYearCovers<T extends NightShow & { imageUrl: string | null }>(
  shows: readonly T[],
  night: NewYearNight
): T[] {
  const turns = new Map<string, number>();
  const next = (key: string) => {
    const turn = turns.get(key) ?? 0;
    turns.set(key, turn + 1);
    return turn;
  };
  return shows.map((show) => {
    if (show.imageUrl || !isNewYearEvent(show, night)) return show;
    const kinds = coverKinds(show);
    const kind = kinds[next(kinds.join()) % kinds.length];
    const version = (next(kind) % COVER_VERSIONS[kind]) + 1;
    return { ...show, imageUrl: `${NEW_YEAR_ART}/${kind}-${version}.webp` };
  });
}

/**
 * The night as a mosaic: in the order things begin, every tile with a picture,
 * and the drawings spread among the real posters so that no stretch of the page
 * is all drawings.
 */
export function newYearMosaic<T extends NightShow & { imageUrl: string | null }>(
  shows: readonly T[],
  night: NewYearNight
): T[] {
  const byStart = withNewYearCovers(
    [...shows].sort(
      (a, b) =>
        (a.startsAt?.getTime() ?? 0) - (b.startsAt?.getTime() ?? 0) ||
        a.title.localeCompare(b.title)
    ),
    night
  );
  const isDrawn = (show: T) => show.imageUrl?.startsWith(NEW_YEAR_ART) ?? false;
  const posters = byStart.filter((show) => !isDrawn(show));
  const drawn = byStart.filter(isDrawn);

  const mosaic: T[] = [];
  let p = 0;
  let d = 0;
  while (p < posters.length || d < drawn.length) {
    // Whichever kind is further behind its share goes next; posters open.
    const posterNext =
      d >= drawn.length || (p < posters.length && p * drawn.length <= d * posters.length);
    mosaic.push(posterNext ? posters[p++] : drawn[d++]);
  }
  return mosaic;
}
