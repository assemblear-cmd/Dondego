import type { Locale } from '@/i18n/config';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { EVENT_CATEGORIES, type EventCategory } from '@/lib/taxonomy';

// Display side of the aggregator event taxonomy (src/lib/taxonomy.ts): the
// emoji a category is drawn with, and the reading of a category slug that
// arrives in a URL. The slugs themselves stay in taxonomy.ts.
//
// There used to be a second, unrelated Eventbrite-style set in
// src/lib/categories.ts, read off the same Event.category this vocabulary
// writes — with no slug in common, so every native event printed its raw slug
// under a generic glyph. That module is gone; this is the only category
// vocabulary the product has.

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
  // Not a flag: Windows draws those as two letters, and none is the language's.
  english: '🗣️',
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

/**
 * The glyph for a category as it was actually stored, whichever vocabulary
 * wrote it: a taxonomy slug, a legacy Eventbrite one, or a raw source label
 * that matches neither and falls back to the generic ticket.
 *
 * Reading the value with the wrong dictionary is what made native events print
 * their slug under a generic glyph, so the lookup lives here once rather than
 * being open-coded next to each `CoverPlaceholder`.
 */
export function eventCategoryEmoji(value: string | undefined | null): string {
  return EVENT_CATEGORY_EMOJI[toEventCategory(value) ?? 'otros'];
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
