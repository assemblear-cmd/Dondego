import type { Locale } from '@/i18n/config';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { EVENT_CATEGORIES, type EventCategory } from '@/lib/taxonomy';

// Display side of the aggregator event taxonomy (src/lib/taxonomy.ts): the
// emoji a category is drawn with, and the reading of a category slug that
// arrives in a URL. The slugs themselves stay in taxonomy.ts.
//
// Not to be confused with src/lib/categories.ts, which holds the unrelated
// Eventbrite-style set the ticketing MVP stores on Event.category.

export const EVENT_CATEGORY_EMOJI: Record<EventCategory, string> = {
  concierto: '🎵',
  festival: '🎉',
  exposicion: '🖼️',
  charla: '🎤',
  'obra-de-teatro': '🎭',
  'evento-interactivo': '🕹️',
  comedia: '😄',
  'fiesta-y-vida-nocturna': '🌃',
  networking: '🤝',
  negocios: '💼',
  tecnologia: '💻',
  gastronomia: '🍽️',
  'curso-taller': '🛠️',
  'salud-y-bienestar': '🧘',
  deportes: '⚽',
  familia: '👨‍👩‍👧',
  cine: '🎬',
  beneficencia: '💗',
  'religion-espiritualidad': '🕯️',
  otros: '🎟️',
};

/**
 * The Eventbrite-style slugs the homepage strips and the older search links
 * still carry (`/events?category=music`). They name the same things as the
 * taxonomy, so an old link keeps working instead of returning nothing.
 */
export const LEGACY_EVENT_CATEGORY_MAP: Record<string, EventCategory> = {
  music: 'concierto',
  nightlife: 'fiesta-y-vida-nocturna',
  'performing-visual-arts': 'obra-de-teatro',
  holidays: 'festival',
  lectures: 'charla',
  hobbies: 'evento-interactivo',
  business: 'negocios',
  'food-drink': 'gastronomia',
};

export function isEventCategorySlug(value: unknown): value is EventCategory {
  return typeof value === 'string' && (EVENT_CATEGORIES as readonly string[]).includes(value);
}

/**
 * A category slug from a URL, read as one of ours: taxonomy slugs pass
 * through, legacy ones are translated, anything else is no filter at all.
 */
export function toEventCategory(value: string | undefined | null): EventCategory | undefined {
  if (!value) return undefined;
  if (isEventCategorySlug(value)) return value;
  return LEGACY_EVENT_CATEGORY_MAP[value];
}

export type DisplayCategory = { slug: EventCategory; label: string; emoji: string };

/** The taxonomy as a menu: slug, label in the reader's language, emoji. */
export function localizedEventCategories(locale: Locale): DisplayCategory[] {
  return EVENT_CATEGORIES.map((slug) => ({
    slug,
    label: eventCategoryLabel(locale, slug),
    emoji: EVENT_CATEGORY_EMOJI[slug],
  }));
}
