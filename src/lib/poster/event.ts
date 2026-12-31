import { sourcePriceIsFree, sourcePriceIsUnknown } from '@/lib/money';
import { isSantiagoMidnight } from '@/lib/scrapers/dates';

// How a poster event is described, independent of where it is published.
//
// The Telegram channel and the Instagram account carry the same facts about
// the same event and differ only in markup, length budget and whether a link
// is allowed to be clickable. Everything that both agree on lives here;
// anything that knows one channel's formatting belongs in that channel's own
// `format` module.

const DISPLAY_TZ = 'America/Santiago';
const LOCALE = 'es-CL';

/** A candidate normalized out of either `Show` or `Event`. */
export type PosterEvent = {
  source: 'show' | 'event';
  id: string;
  title: string;
  venue: string | null;
  city: string | null;
  startsAt: Date | null;
  description: string | null;
  /** Set when `description` is only the organizer's summary of a longer text. */
  fullDescription?: string | null;
  imageUrl: string | null;
  /** Direct link to buy/reserve — never a venue homepage. */
  ticketUrl: string;
  priceText: string | null;
  categories: string[];
  /** The source's own word for it ("Ópera"), finer than any category here. */
  genre?: string | null;
};

// Aggregator taxonomy (EVENT_CATEGORIES in src/lib/taxonomy.ts), not the
// homepage's Eventbrite categories — the two sets are different and must not
// be mixed.
export const CATEGORY_EMOJI: Record<string, string> = {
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
  english: '🗣',
};

export const CATEGORY_HASHTAG: Record<string, string> = {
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
  english: '#EnIngles',
};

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
 * midnight; announcing "· 00:00" invents a showtime nobody published.
 * Organizer events are exempt — their time came from a form, so a midnight
 * one is deliberate.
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
    // Not `hour12: false`: on Node 20, which the posters run on, that prints
    // half past midnight as "24:30".
    hourCycle: 'h23',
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

export function priceLine(event: PosterEvent): string | null {
  if (sourcePriceIsFree(event.priceText)) return 'Entrada liberada';
  if (!event.priceText || sourcePriceIsUnknown(event.priceText)) return null;
  return event.priceText.trim();
}

export function ticketLabel(event: PosterEvent): string {
  if (sourcePriceIsFree(event.priceText)) return 'Reservar entrada';
  if (!event.priceText || sourcePriceIsUnknown(event.priceText)) return 'Entradas e información';
  return 'Comprar entradas';
}

export function leadEmoji(event: PosterEvent): string {
  for (const category of event.categories) {
    const emoji = CATEGORY_EMOJI[category];
    if (emoji) return emoji;
  }
  return '📌';
}

/** The one category hashtag the event earns, or null when it has no mapping. */
export function categoryHashtag(event: PosterEvent): string | null {
  for (const category of event.categories) {
    const tag = CATEGORY_HASHTAG[category];
    if (tag) return tag;
  }
  return null;
}
