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
