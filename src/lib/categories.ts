import { defaultLocale, type Locale } from '@/i18n/config';

export type Category = { slug: string; label: string; emoji: string };

// Category set mirrors the reference landing page (with "Lectures" in place of "Dating").
export const CATEGORIES: Category[] = [
  { slug: 'music', label: 'Music', emoji: '🎵' },
  { slug: 'nightlife', label: 'Nightlife', emoji: '🪩' },
  { slug: 'performing-visual-arts', label: 'Performing & Visual Arts', emoji: '🎭' },
  { slug: 'holidays', label: 'Holidays', emoji: '🎉' },
  { slug: 'lectures', label: 'Lectures', emoji: '🎓' },
  { slug: 'hobbies', label: 'Hobbies', emoji: '🎮' },
  { slug: 'business', label: 'Business', emoji: '💼' },
  { slug: 'food-drink', label: 'Food & Drink', emoji: '🍴' },
];

// The slugs above are the storage format and stay English; what the reader sees
// is looked up per language. Same arrangement as the aggregator taxonomy in
// i18n/homeNav.ts, so both category vocabularies are translated the same way.
const CATEGORY_LABELS: Record<Locale, Record<string, string>> = {
  es: {
    music: 'Música',
    nightlife: 'Vida nocturna',
    'performing-visual-arts': 'Artes escénicas y visuales',
    holidays: 'Fiestas',
    lectures: 'Charlas',
    hobbies: 'Pasatiempos',
    business: 'Negocios',
    'food-drink': 'Gastronomía',
  },
  en: Object.fromEntries(CATEGORIES.map((c) => [c.slug, c.label])),
};

export function categoryLabel(slug: string, locale: Locale = defaultLocale): string {
  return CATEGORY_LABELS[locale]?.[slug] ?? CATEGORY_LABELS[defaultLocale][slug] ?? slug;
}

/** The category list with labels in the active language, for menus and chips. */
export function localizedCategories(locale: Locale): Category[] {
  return CATEGORIES.map((c) => ({ ...c, label: categoryLabel(c.slug, locale) }));
}

export function categoryEmoji(slug: string): string {
  const found = CATEGORIES.find((c) => c.slug === slug);
  return found ? found.emoji : '🎟️';
}
