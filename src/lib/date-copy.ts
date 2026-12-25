import { getDictionary, type Locale } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { fold, plainTitle } from '@/lib/show-meta';
import { listedCategories, type EventCategory } from '@/lib/taxonomy';
import { santiagoDateKey } from '@/lib/weekend';

// What one day of the calendar says about itself in a search result.
//
// People look a day up by its date: "eventos 31 de octubre 2026" is what they
// type, and those pages are clicked several times as often as an event's own.
// So the title opens with those words in that order. The description used to
// be the site's, the same on every day; now it counts what the day holds and
// names a few of the things on it.

export type DateCopyShow = {
  title: string;
  startsAt: Date | null;
  categories: readonly string[];
  isFree?: boolean;
};

const DISPLAY_TZ = 'America/Santiago';
const LOCALE_TAGS: Record<Locale, string> = { es: 'es-CL', en: 'en-US' };

/** How many events the description names. */
const NAMED_EVENTS = 3;

/** A longer name would leave no room for the others. */
const NAME_MAX = 40;

/**
 * Whose names go first. One from each kind before a second from any, so a day
 * is described by its range and not by three parties in a row.
 */
const NAMING_ORDER: readonly EventCategory[] = [
  'concierto',
  'obra-de-teatro',
  'comedia',
  'festival',
  'fiesta-y-vida-nocturna',
  'exposicion',
  'familia',
  'cine',
  'gastronomia',
  'deportes',
];

/**
 * Listings that carry a date without being something to go to that day. A
 * ticketing platform files a season pass under the day its sale closes.
 */
const NOT_AN_OUTING = /\b(abonos?|membresias?|convocatorias?)\b/;

/**
 * Where a title starts repeating the day it is on: "Jorge Alis-MALON - Sabado
 * 26 Diciembre 20 hrs".
 */
const DAY_TAIL =
  /[\s\-–—·:]*\b(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\s+\d{1,2}\b.*$/iu;

function dateParts(locale: Locale, dateKey: string) {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(LOCALE_TAGS[locale] ?? LOCALE_TAGS.es, {
      ...options,
      timeZone: DISPLAY_TZ,
    }).format(new Date(`${dateKey}T12:00:00Z`));

  return {
    dayMonth: format({ day: 'numeric', month: 'long' }),
    weekday: format({ weekday: 'long' }),
    year: dateKey.slice(0, 4),
  };
}

/** "Eventos 31 de diciembre 2026 en Santiago: panoramas del jueves" */
export function dateMetaTitle(locale: Locale, dateKey: string): string {
  return fill(getDictionary(locale).datePage.seoTitle, dateParts(locale, dateKey));
}

/** The event's name alone, without the venue or the date tacked onto it. */
function eventName(title: string): string {
  const plain = plainTitle(title).normalize('NFC').split(' @ ')[0].trim();
  // A title that is nothing but its date is still the only name there is.
  return plain.replace(DAY_TAIL, '').trim() || plain;
}

/**
 * Up to three events of the day, one of each kind while there are kinds left.
 *
 * Only what begins that day is named: a run that has been open for a month is
 * on the page, but it is not what makes this day different from the last.
 */
export function namedEvents(shows: readonly DateCopyShow[], dateKey: string): string[] {
  const seen = new Set<string>();
  const candidates = shows.flatMap((show) => {
    if (!show.startsAt || santiagoDateKey(show.startsAt) !== dateKey) return [];
    const name = eventName(show.title);
    const key = fold(name);
    if (!name || name.length > NAME_MAX || NOT_AN_OUTING.test(key) || seen.has(key)) return [];
    // The same night is often listed by the venue and by the ticket seller.
    seen.add(key);
    return [{ name, categories: listedCategories(show.categories) }];
  });

  const named: string[] = [];
  let found = true;
  while (found && named.length < NAMED_EVENTS) {
    found = false;
    for (const category of NAMING_ORDER) {
      const next = candidates.find(
        ({ name, categories }) => categories.includes(category) && !named.includes(name)
      );
      if (!next) continue;
      named.push(next.name);
      found = true;
      if (named.length === NAMED_EVENTS) break;
    }
  }
  return named;
}

/**
 * "40 eventos en Santiago el jueves 31 de diciembre de 2026: Anyma, Los Mirlos
 * y más. 6 gratis. Con hora, lugar, precio y entradas."
 *
 * The count is the one printed at the top of the page.
 */
export function dateMetaDescription(
  locale: Locale,
  dateKey: string,
  shows: readonly DateCopyShow[]
): string {
  const t = getDictionary(locale).datePage;
  const date = fill(t.seoDate, dateParts(locale, dateKey));
  if (shows.length === 0) return fill(t.seoEmpty, { date });

  const count = `${shows.length} ${shows.length === 1 ? t.eventSingular : t.eventsCount}`;
  const free = shows.filter((show) => show.isFree).length;
  const named = namedEvents(shows, dateKey);
  // "And more" only when there is more than what was just named.
  const names =
    named.length < shows.length
      ? fill(t.seoAndMore, { names: named.join(', ') })
      : named.join(', ');

  return [
    named.length > 0
      ? fill(t.seoNamed, { count, date, names })
      : fill(t.seoCounted, { count, date }),
    free > 0 ? fill(t.seoFree, { free }) : null,
    t.seoClosing,
  ]
    .filter(Boolean)
    .join(' ');
}
