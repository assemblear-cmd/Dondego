import { PHOTO_CAPTION_LIMIT } from '@/lib/telegram/client';
import { sourcePriceIsFree, sourcePriceIsUnknown } from '@/lib/money';
import { isSantiagoMidnight } from '@/lib/scrapers/dates';

// Composition of the channel post. The caption carries everything the post is
// required to show — title, venue, short description and the ticket link — and
// the poster image itself is the photo the caption hangs off.

const DISPLAY_TZ = 'America/Santiago';
const LOCALE = 'es-CL';

/** Room the description may take once the fixed lines are budgeted for. */
const DESCRIPTION_MAX = 320;
/** Below this a truncated description reads as noise, so it is dropped. */
const DESCRIPTION_MIN = 60;

/** A candidate normalized out of either `Show` or `Event`. */
export type PosterEvent = {
  source: 'show' | 'event';
  id: string;
  title: string;
  venue: string | null;
  city: string | null;
  startsAt: Date | null;
  description: string | null;
  imageUrl: string | null;
  /** Direct link to buy/reserve — never a venue homepage. */
  ticketUrl: string;
  priceText: string | null;
  categories: string[];
};

// Aggregator taxonomy (EVENT_CATEGORIES in src/lib/taxonomy.ts), not the
// homepage's Eventbrite categories — the two sets are different and must not
// be mixed.
const CATEGORY_EMOJI: Record<string, string> = {
  concierto: '🎵',
  festival: '🎪',
  exposicion: '🖼',
  charla: '🎙',
  'obra-de-teatro': '🎭',
  'evento-interactivo': '✨',
  comedia: '😄',
  'fiesta-y-vida-nocturna': '🌃',
  networking: '🤝',
  negocios: '💼',
  tecnologia: '💻',
  gastronomia: '🍽',
  'curso-taller': '🛠',
  'salud-y-bienestar': '🧘',
  deportes: '⚽',
  familia: '👨‍👩‍👧',
  cine: '🎬',
  beneficencia: '❤️',
  'religion-espiritualidad': '🕊',
  otros: '📌',
};

const CATEGORY_HASHTAG: Record<string, string> = {
  concierto: '#Conciertos',
  festival: '#Festivales',
  exposicion: '#Exposiciones',
  charla: '#Charlas',
  'obra-de-teatro': '#Teatro',
  'evento-interactivo': '#Experiencias',
  comedia: '#Comedia',
  'fiesta-y-vida-nocturna': '#VidaNocturna',
  networking: '#Networking',
  negocios: '#Negocios',
  tecnologia: '#Tecnologia',
  gastronomia: '#Gastronomia',
  'curso-taller': '#Talleres',
  'salud-y-bienestar': '#Bienestar',
  deportes: '#Deportes',
  familia: '#Familia',
  cine: '#Cine',
  beneficencia: '#Beneficencia',
  'religion-espiritualidad': '#Espiritualidad',
};

/** Telegram's HTML mode only reserves these three. */
export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Scraped descriptions arrive with markup, entities and hard-wrapped
 * whitespace from the venue's CMS. Flatten to one readable paragraph.
 */
export function cleanDescription(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6])>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Trims to `limit`, preferring a sentence end and falling back to a word. */
export function truncate(text: string, limit: number): string {
  if (text.length <= limit) return text;

  const window = text.slice(0, limit);
  const sentenceEnd = Math.max(
    window.lastIndexOf('. '),
    window.lastIndexOf('! '),
    window.lastIndexOf('? ')
  );
  // Only honour a sentence break that leaves a substantial paragraph; a break
  // at character 12 of a 320-character budget is worse than a word cut.
  if (sentenceEnd > limit * 0.5) return window.slice(0, sentenceEnd + 1);

  const wordEnd = window.lastIndexOf(' ');
  return `${(wordEnd > 0 ? window.slice(0, wordEnd) : window).replace(/[,;:—-]+$/, '')}…`;
}

/**
 * The day, and the hour when there is one to give.
 *
 * A scraped listing whose source printed only a date sits on Santiago
 * midnight; announcing "· 00:00" to the channel invents a showtime nobody
 * published. Organizer events are exempt — their time came from a form, so a
 * midnight one is deliberate.
 */
export function formatWhen(
  startsAt: Date | null,
  source: PosterEvent['source'] = 'event'
): string | null {
  if (!startsAt) return null;
  const day = new Intl.DateTimeFormat(LOCALE, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: DISPLAY_TZ,
  }).format(startsAt);
  const dayLabel = day.replace(/\./g, '');
  if (source === 'show' && isSantiagoMidnight(startsAt)) return dayLabel;
  const time = new Intl.DateTimeFormat(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: DISPLAY_TZ,
  }).format(startsAt);
  return `${dayLabel} · ${time}`;
}

/** "Venue, City", skipping either half when it is missing or duplicated. */
export function formatPlace(event: PosterEvent): string | null {
  const venue = event.venue?.trim();
  const city = event.city?.trim();
  if (!venue) return city || null;
  if (!city || venue.toLowerCase().includes(city.toLowerCase())) return venue;
  return `${venue}, ${city}`;
}

function priceLine(event: PosterEvent): string | null {
  if (sourcePriceIsFree(event.priceText)) return 'Entrada liberada';
  if (!event.priceText || sourcePriceIsUnknown(event.priceText)) return null;
  return event.priceText.trim();
}

function ticketLabel(event: PosterEvent): string {
  if (sourcePriceIsFree(event.priceText)) return 'Reservar entrada';
  if (!event.priceText || sourcePriceIsUnknown(event.priceText)) return 'Entradas e información';
  return 'Comprar entradas';
}

function leadEmoji(event: PosterEvent): string {
  for (const category of event.categories) {
    const emoji = CATEGORY_EMOJI[category];
    if (emoji) return emoji;
  }
  return '📌';
}

function hashtags(event: PosterEvent): string {
  const tags = ['#DondeGO', '#Santiago'];
  for (const category of event.categories) {
    const tag = CATEGORY_HASHTAG[category];
    if (tag && !tags.includes(tag)) {
      tags.push(tag);
      break;
    }
  }
  return tags.join(' ');
}

function link(url: string, label: string): string {
  // The href is attribute-quoted, so a literal quote in a scraped URL would
  // break out of it; encodeURI leaves an already-encoded URL alone.
  return `<a href="${encodeURI(url).replace(/"/g, '%22')}">${escapeHtml(label)}</a>`;
}

export type CaptionOptions = {
  /** Set for the weekend bucket, which gets its own banner line. */
  isThisWeekend?: boolean;
  limit?: number;
};

/**
 * Builds the post body. `limit` is honoured by shrinking the description —
 * every other line is required content and is never dropped.
 */
export function buildCaption(event: PosterEvent, options: CaptionOptions = {}): string {
  const limit = options.limit ?? PHOTO_CAPTION_LIMIT;

  const head: string[] = [];
  if (options.isThisWeekend) head.push('🔥 <b>ESTE FIN DE SEMANA</b>');
  head.push(`${leadEmoji(event)} <b>${escapeHtml(event.title.trim())}</b>`);

  const facts: string[] = [];
  const place = formatPlace(event);
  if (place) facts.push(`📍 ${escapeHtml(place)}`);
  const when = formatWhen(event.startsAt, event.source);
  if (when) facts.push(`🗓 ${escapeHtml(when)}`);
  const price = priceLine(event);
  if (price) facts.push(`🎟 ${escapeHtml(price)}`);

  const tail = `👉 ${link(event.ticketUrl, ticketLabel(event))}\n\n${hashtags(event)}`;
  const fixed = [head.join('\n'), facts.join('\n'), tail].filter(Boolean);
  // Two extra newlines join the description into the body.
  const room = Math.min(DESCRIPTION_MAX, limit - fixed.join('\n\n').length - 2);

  const description = cleanDescription(event.description);
  const blurb = room >= DESCRIPTION_MIN && description ? truncate(description, room) : '';

  const sections = blurb ? [fixed[0], fixed[1], escapeHtml(blurb), fixed[2]] : fixed;
  return sections.filter(Boolean).join('\n\n');
}

/**
 * Body for the text-only fallback. Same content; it keeps the caption budget
 * so a post reads identically however it had to be delivered.
 */
export function buildFallbackText(event: PosterEvent, options: CaptionOptions = {}): string {
  return buildCaption(event, options);
}
