// Turning what a Chilean listing prints into an instant.
//
// Repertoire dates scraped from these sites are Santiago wall-clock times.
// `new Date(y, mo, d, ...)` would interpret them in the *host* timezone (UTC on
// Vercel), shifting every showtime by Chile's offset. santiagoTime() pins the
// components to America/Santiago and returns the matching UTC instant; the zone
// offset is read via Intl, so CLT (−04) / CLST (−03) DST is handled with no
// hardcoded value.

export const SANTIAGO_TZ = 'America/Santiago';

export const MONTHS_ES: Record<string, number> = {
  enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5,
  julio: 6, agosto: 7, septiembre: 8, setiembre: 8, octubre: 9, noviembre: 10, diciembre: 11,
};

const MONTH_NAMES_ES = Object.keys(MONTHS_ES).join('|');

/** Half a day of slack, so an event still running tonight is not "past". */
export const PAST_GRACE_MS = 12 * 60 * 60 * 1000;

function santiagoOffsetMs(utcMs: number): number {
  // (Santiago wall-clock reading of this instant) − (its UTC reading) = offset.
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: SANTIAGO_TZ,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const f = (type: string) => {
    const p = parts.find((x) => x.type === type);
    return p ? parseInt(p.value, 10) : 0;
  };
  return Date.UTC(f('year'), f('month') - 1, f('day'), f('hour'), f('minute'), f('second')) - utcMs;
}

export function santiagoTime(year: number, month: number, day: number, hh = 0, mm = 0): Date {
  // Treat the components as UTC, then subtract Santiago's offset at that instant
  // to land on the UTC instant whose Santiago wall clock matches the input.
  const asUtc = Date.UTC(year, month, day, hh, mm);
  const first = asUtc - santiagoOffsetMs(asUtc);
  // Chile changes its clocks at midnight, so on those two nights the offset read
  // at `asUtc` is not the one in force at the answer. Midnight of 4 April 2027
  // came out as 23:00 on the 3rd — the wrong day.
  const second = asUtc - santiagoOffsetMs(first);
  if (first === second || first + santiagoOffsetMs(first) === asUtc) return new Date(first);
  // In spring the clock skips midnight altogether; the day then starts at the
  // first instant that exists, the later of the two.
  return new Date(second + santiagoOffsetMs(second) === asUtc ? second : Math.max(first, second));
}

/** The Santiago wall-clock reading of an instant, as calendar components. */
export function santiagoParts(d: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: SANTIAGO_TZ,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }).formatToParts(d);
  const f = (type: string) => {
    const p = parts.find((x) => x.type === type);
    return p ? parseInt(p.value, 10) : 0;
  };
  return { year: f('year'), month: f('month') - 1, day: f('day'), hour: f('hour'), minute: f('minute') };
}

/**
 * Whether an instant lands on Santiago midnight — what a source that printed a
 * bare date ("startDate": "2026-08-21") leaves behind. Nothing in the catalogue
 * really starts at 00:00, so this reads as "the source never said what time".
 */
export function isSantiagoMidnight(d: Date): boolean {
  const { year, month, day, hour, minute } = santiagoParts(d);
  if (hour === 0 && minute === 0) return true;
  // The one night a year that has no 00:00 opens at 01:00 instead.
  return d.getTime() === santiagoTime(year, month, day).getTime();
}

/** The same Santiago day, moved to the given wall-clock time. */
export function withSantiagoTime(d: Date, hour: number, minute: number): Date {
  const { year, month, day } = santiagoParts(d);
  return santiagoTime(year, month, day, hour, minute);
}

// schema.org dates are ISO 8601, but theater feeds often omit the timezone
// (e.g. GAM emits "2026-10-02T19:30:00"). A string carrying an offset (Z or
// ±hh:mm) is an absolute instant; an offset-less one is the venue's Santiago
// wall-clock time, so anchor it there rather than let `new Date()` read it in
// the host timezone.
export function isoToInstant(value: string): Date | null {
  const s = value.trim();
  if (/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(s)) {
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) {
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }
  return santiagoTime(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
}

/** The month a Spanish month name stands for, or null if it is not one. */
export function spanishMonth(name: string): number | null {
  const month = MONTHS_ES[name.toLowerCase()];
  return month == null ? null : month;
}

/**
 * The last minute of the Santiago day an instant falls on — where a run whose
 * source named its last day but no hour is taken to end. Midnight would close
 * it before that day had begun.
 */
export function endOfSantiagoDay(d: Date): Date {
  return withSantiagoTime(d, 23, 59);
}

/**
 * A year the listing left out. Ticketeras write "20 de agosto" for a date that
 * may be months away, so a day already well past in the current year belongs to
 * the next one.
 */
function inferYear(month: number, day: number, hh: number, mm: number, now: number): number {
  const thisYear = new Date(now).getFullYear();
  const candidate = santiagoTime(thisYear, month, day, hh, mm).getTime();
  return candidate < now - 30 * 864e5 ? thisYear + 1 : thisYear;
}

export interface DateRange {
  startsAt: Date | null;
  endsAt: Date | null;
}

/**
 * The run a Spanish date line describes, as an instant range.
 *
 * Ticketeras print the same fact a dozen ways — "16 de agosto 2026",
 * "24 y 25 de Octubre de 2026", "19 de agosto 2026 - 28 de octubre 2026",
 * "21, 22 y 23 de Septiembre 2026", and, when a run has too many functions to
 * list, just "Agosto 2026" or "Agosto a Octubre 2026". Dated forms win: every
 * day mentioned is collected, the first one still ahead of us opens the run and
 * the last one closes it. A line naming only months is read as covering those
 * months whole — the honest reading of "Agosto 2026", and better than inventing
 * a day the source never printed.
 *
 * `hour`/`minute` set the time of day for dated forms. Leave `hour` out when the
 * source printed no time: the start then sits on Santiago midnight, which every
 * surface reads as "no hour given" (see isSantiagoMidnight), and a run stays
 * open to the end of its last day. There is deliberately no evening default.
 * There used to be one, 19:00, and it was published as fact: a stadium tour with
 * sessions from 10:00 to 16:00 went out to the channel as "sábado · 19:00".
 *
 * A month-only run starts at midnight on the 1st and ends at midnight after the
 * last month named.
 */
export function parseSpanishDateRange(
  text: string,
  options: { hour?: number; minute?: number; now?: number } = {}
): DateRange {
  const hourKnown = options.hour != null;
  const hh = options.hour ?? 0;
  const mm = hourKnown ? (options.minute ?? 0) : 0;
  const now = options.now ?? Date.now();

  // "24, 25 y 26 de octubre 2026" — the days share one month name, so read the
  // whole day list that precedes it rather than only the day next to "de".
  const dated = new RegExp(
    `((?:\\d{1,2}\\s*(?:,|y|al?|-|–)\\s*)*\\d{1,2})\\s+de\\s+(${MONTH_NAMES_ES})(?:\\s+(?:de\\s+)?(\\d{4}))?`,
    'gi'
  );
  const days: number[] = [];
  for (const m of text.matchAll(dated)) {
    const month = spanishMonth(m[2]);
    if (month == null) continue;
    for (const raw of m[1].split(/\D+/).filter(Boolean)) {
      const day = parseInt(raw, 10);
      if (day < 1 || day > 31) continue;
      const year = m[3] ? parseInt(m[3], 10) : inferYear(month, day, hh, mm, now);
      const t = santiagoTime(year, month, day, hh, mm).getTime();
      if (!isNaN(t)) days.push(t);
    }
  }

  if (days.length > 0) {
    days.sort((a, b) => a - b);
    // Without an hour a day is still ahead until it is over, not until noon.
    const upcoming = days.find((t) =>
      hourKnown ? t >= now - PAST_GRACE_MS : endOfSantiagoDay(new Date(t)).getTime() >= now
    );
    const last = new Date(days[days.length - 1]);
    return {
      startsAt: new Date(upcoming ?? days[0]),
      endsAt: days.length > 1 ? (hourKnown ? last : endOfSantiagoDay(last)) : null,
    };
  }

  // No day anywhere: fall back to the months the line names.
  const months = [...text.matchAll(new RegExp(`(${MONTH_NAMES_ES})`, 'gi'))]
    .map((m) => spanishMonth(m[1]))
    .filter((month): month is number => month != null);
  if (months.length === 0) return { startsAt: null, endsAt: null };

  const year = parseInt(text.match(/\b(20\d{2})\b/)?.[1] ?? '', 10) || new Date(now).getFullYear();
  return {
    // A month already under way still runs from its 1st; what to do with a run
    // that began before today is the listing queries' call, not the parser's.
    startsAt: santiagoTime(year, months[0], 1),
    endsAt: santiagoTime(year, months[months.length - 1] + 1, 1),
  };
}
