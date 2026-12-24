import { isSantiagoMidnight } from '@/lib/scrapers/dates';

// Prices are not formatted here: `formatPriceLabel` in src/lib/money.ts is the
// single formatter for every amount a visitor reads.

// This is a Santiago-only listings app, so dates render in America/Santiago
// regardless of the server's timezone (UTC on Vercel). Without this, stored
// instants would display shifted by Chile's offset.
const DISPLAY_TZ = 'America/Santiago';

// Map the UI's locale codes to BCP-47 tags. Spanish uses Chilean conventions
// ("lun, 23 jun"); English keeps US conventions (12h AM/PM). Callers that omit
// `locale` keep the previous en-US behavior.
const LOCALE_TAGS: Record<string, string> = { es: 'es-CL', en: 'en-US' };

// Chile reads and writes clock times as "19:30", but Intl's own es-CL default
// is a 12h clock ("7:30 p. m."), so the 24h clock is forced here rather than
// left to the locale. English stays on AM/PM.
const HOUR12: Record<string, boolean> = { es: false, en: true };

function localeTag(locale: string): string {
  return LOCALE_TAGS[locale] ?? LOCALE_TAGS.en;
}

function usesHour12(locale: string): boolean {
  return HOUR12[locale] ?? HOUR12.en;
}

export function formatDate(d: Date | string, locale = 'en'): string {
  const date = d instanceof Date ? d : new Date(d);
  return new Intl.DateTimeFormat(localeTag(locale), {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: DISPLAY_TZ,
  }).format(date);
}

export function formatTime(d: Date | string, locale = 'en'): string {
  const date = d instanceof Date ? d : new Date(d);
  return new Intl.DateTimeFormat(localeTag(locale), {
    hour: 'numeric',
    minute: '2-digit',
    hour12: usesHour12(locale),
    timeZone: DISPLAY_TZ,
  }).format(date);
}

export function formatDateTime(d: Date | string, locale = 'en'): string {
  return `${formatDate(d, locale)} · ${formatTime(d, locale)}`;
}

/**
 * The clock time a scraped listing carries, or null when it carries none.
 *
 * A source that printed only a date leaves its show on Santiago midnight, and
 * nothing in the catalogue really begins at 00:00 — so rendering that as a
 * showtime states something the source never said. A reader planning an evening
 * around "· 00:00" is misled by a storage default, which is why every surface
 * that draws a scraped show asks this instead of formatting the instant.
 *
 * Organizer events keep their time either way: someone chose it in a form that
 * does not land on midnight by accident.
 */
export function formatShowTime(d: Date | string, locale = 'en'): string | null {
  const date = d instanceof Date ? d : new Date(d);
  return isSantiagoMidnight(date) ? null : formatTime(date, locale);
}

/** Date, plus the time only when the source actually printed one. */
export function formatShowDateTime(d: Date | string, locale = 'en'): string {
  const time = formatShowTime(d, locale);
  return time ? `${formatDate(d, locale)} · ${time}` : formatDate(d, locale);
}

/** The calendar year an instant falls in, in Santiago. */
function santiagoYear(date: Date): string {
  return new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: DISPLAY_TZ }).format(date);
}

/**
 * The day a listing is on, as short as a tile needs it: "sáb, 26 dic", with the
 * year only when it is not this one — a catalogue that runs into the end of
 * next year has two different 11 de febrero ahead of it.
 */
export function formatDayShort(d: Date | string, locale = 'en', now: Date = new Date()): string {
  const date = d instanceof Date ? d : new Date(d);
  return new Intl.DateTimeFormat(localeTag(locale), {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(santiagoYear(date) === santiagoYear(now) ? {} : { year: 'numeric' }),
    timeZone: DISPLAY_TZ,
  }).format(date);
}

/**
 * "Thu, Aug 20 · 13:00" — the app's console line, without the year.
 *
 * A console row puts the date next to a status chip on a phone, and the full
 * line loses its time to the ellipsis there. The year is on the event page and
 * in the form, which is where it matters.
 */
export function formatDateTimeShort(d: Date | string, locale = 'en'): string {
  const date = d instanceof Date ? d : new Date(d);
  const day = new Intl.DateTimeFormat(localeTag(locale), {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: DISPLAY_TZ,
  }).format(date);
  return `${day} · ${formatTime(d, locale)}`;
}
