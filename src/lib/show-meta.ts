import { getDictionary, type Locale } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { isRunUnderWay } from '@/lib/data/showQuery';
import { isEditorialPick, sourceSiteName } from '@/lib/event-href';
import { formatShowTime } from '@/lib/format';
import { formatPriceLabel } from '@/lib/money';
import { splitVenue } from '@/lib/places';

// What a listing's page says about itself in a search result.
//
// The title used to be the event's name and nothing else: "Pitbull". A reader
// searching "pitbull chile 2027" or "entradas pitbull" saw a result that did
// not say it was in Chile, when, or where, next to nine that did — thousands of
// impressions on the first page of Google and a click for one in five hundred.
// The page knows all three, so its title says them, in the order they matter
// and for as long as they fit.

/**
 * How much of a title a search result shows, give or take, before " · DondeGO"
 * is added to it. Past this the least useful piece is dropped rather than
 * letting the search engine cut wherever it likes.
 */
export const META_TITLE_MAX = 64;
export const META_DESCRIPTION_MAX = 200;

/** The kinds an audience follows from country to country: "X en Chile". */
const TOURING_CATEGORIES: readonly string[] = ['concierto', 'festival'];

const DISPLAY_TZ = 'America/Santiago';
const LOCALE_TAGS: Record<Locale, string> = { es: 'es-CL', en: 'en-US' };

export type ShowMetaInput = {
  title: string;
  description: string | null;
  startsAt: Date | null;
  endsAt?: Date | null;
  venue: string | null;
  categories: readonly string[];
  priceText: string | null;
  priceCents: number | null;
  isFree?: boolean;
  currency: string;
  sourceUrl: string | null;
  theater: { name: string; slug?: string | null };
};

export type ShowMetaContext = {
  locale: Locale;
  now: Date;
  /** The show is over: the page stays, but there is nothing left to buy. */
  over: boolean;
  /** The venue's own name, when its page is known; the listing's word if not. */
  placeName?: string | null;
};

/** Text to compare by: no accents, no capitals. */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** The title without the emoji and stars that promoters decorate it with. */
export function plainTitle(title: string): string {
  const plain = title
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}★☆✦✨|]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // A title made of nothing else is still the only name the event has.
  return plain || title.trim();
}

function day(date: Date, locale: Locale, month: 'short' | 'long'): string {
  return new Intl.DateTimeFormat(LOCALE_TAGS[locale] ?? LOCALE_TAGS.es, {
    day: 'numeric',
    month,
    year: 'numeric',
    timeZone: DISPLAY_TZ,
  }).format(date);
}

/** A run under way is known by its closing day; anything else by its first. */
function whenText(show: ShowMetaInput, ctx: ShowMetaContext, month: 'short' | 'long'): string | null {
  if (isRunUnderWay(show, ctx.now)) {
    return fill(getDictionary(ctx.locale).showMeta.until, { day: day(show.endsAt, ctx.locale, month) });
  }
  return show.startsAt ? day(show.startsAt, ctx.locale, month) : null;
}

function venueName(show: ShowMetaInput, ctx: ShowMetaContext): string {
  const listed = show.venue?.trim() ? splitVenue(show.venue).name : show.theater.name;
  return (ctx.placeName ?? listed).trim();
}

/** "Pitbull en Chile: 11 feb 2027, Santander Arena | Entradas" */
export function showMetaTitle(show: ShowMetaInput, ctx: ShowMetaContext): string {
  const t = getDictionary(ctx.locale).showMeta;
  const name = plainTitle(show.title);
  const folded = fold(name);

  // Not said twice: plenty of titles already carry the country or the house.
  const placed = /\b(chile|santiago)\b/.test(folded)
    ? name
    : fill(show.categories.some((c) => TOURING_CATEGORIES.includes(c)) ? t.inChile : t.inSantiago, {
        name,
      });
  const when = whenText(show, ctx, 'short');
  const venue = venueName(show, ctx);
  const where = venue && !folded.includes(fold(venue)) ? venue : null;
  const status = ctx.over
    ? t.finished
    : show.isFree
      ? t.free
      : // Announced in the press: the page has no tickets to lead to.
        isEditorialPick(show)
        ? undefined
        : t.tickets;

  const compose = (head: string, details: (string | null)[], tail?: string) => {
    const known = details.filter(Boolean).join(', ');
    return `${known ? `${head}: ${known}` : head}${tail ? ` | ${tail}` : ''}`;
  };

  return (
    [
      compose(placed, [when, where], status),
      compose(placed, [when, where]),
      compose(placed, [when], status),
      compose(placed, [when]),
      compose(name, [when]),
    ].find((title) => title.length <= META_TITLE_MAX) ?? name
  );
}

/**
 * What is left of a source's own text once the facts are stated. PuntoTicket
 * opens every description by repeating the name, the venue and the date, and
 * closes it by naming itself.
 */
function sourceText(description: string | null): string {
  return (description ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^entradas para .{1,200}?\bhrs?\.\s*/i, '')
    .replace(/\s*compra en punto ?ticket\.?$/i, '')
    .trim();
}

/** When, where, for how much and who sells it; then the source's own words. */
export function showMetaDescription(show: ShowMetaInput, ctx: ShowMetaContext): string {
  const t = getDictionary(ctx.locale).showMeta;
  const name = plainTitle(show.title);
  const venue = venueName(show, ctx);
  const when = whenText(show, ctx, 'long');
  const time = show.startsAt && show.startsAt >= ctx.now ? formatShowTime(show.startsAt, ctx.locale) : null;
  const date = [when, time].filter(Boolean).join(', ');
  const site = sourceSiteName(show.sourceUrl);
  const price = formatPriceLabel(show.priceCents, show.currency, { freeLabel: t.free });

  const where = venue ? fill(t.at, { name, venue }) : fill(t.inSantiago, { name });
  const facts = [
    `${date ? `${where}: ${date}` : where}.`,
    ...(ctx.over
      ? [t.over]
      : [
          price ? `${price}.` : null,
          site && !show.isFree && !isEditorialPick(show) ? fill(t.ticketsAt, { site }) : null,
        ]),
  ]
    .filter(Boolean)
    .join(' ');

  const text = [facts, sourceText(show.description)].filter(Boolean).join(' ');
  if (text.length <= META_DESCRIPTION_MAX) return text;
  // Cut between words, so the last thing read is not half of one.
  const cut = text.slice(0, META_DESCRIPTION_MAX - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).replace(/[\s,;:.]+$/, '')}…`;
}
