import { eventCategoryLabel } from '@/i18n/homeNav';
import { cleanDescription, type PosterEvent } from '@/lib/poster/event';
import { plain } from '@/lib/instagram/poster-text';
import { kindsOf, listedCategories } from '@/lib/taxonomy';

// What a story says about an event whose poster does not: its name and what kind
// of event it is. "El Cascanueces — Ballet".

export type StoryLabel = { title: string; kind: string };

/** Kinds the site files together under "Teatro" and a reader does not. */
const STAGE_KINDS: [RegExp, string][] = [
  // "Ópera prima" is a debut, and "El fantasma de la ópera" is not an opera.
  [/(?<!\bla )\bopera\b(?! prima)/, 'Ópera'],
  [/\bballet\b/, 'Ballet'],
  [/(?<!\bla )\bdanza\b/, 'Danza'],
  [/\bmusical\b/, 'Musical'],
  [/\b(?:circo|cirque)\b/, 'Circo'],
  [/\b(?:titeres|marionetas)\b/, 'Títeres'],
  [/\bstand up\b/, 'Stand-up'],
];

/** Where a title may be trusted to name one of those kinds. */
const STAGE_CATEGORIES = ['obra-de-teatro', 'concierto', 'comedia', 'familia'];

export function eventKind(event: Pick<PosterEvent, 'title' | 'genre' | 'categories'>): string {
  const [category = 'otros'] = kindsOf(listedCategories(event.categories));
  const kindsIn = (text: string | null | undefined) => {
    const words = plain(text ?? '');
    return STAGE_KINDS.filter(([pattern]) => pattern.test(words)).map(([, kind]) => kind);
  };
  const byGenre = kindsIn(event.genre);
  const byTitle = STAGE_CATEGORIES.includes(category) ? kindsIn(event.title) : [];
  // The title settles a double genre: the Municipal files everything danced
  // under "Ballet y danza".
  const kind = byGenre.find((one) => byTitle.includes(one)) ?? byGenre[0] ?? byTitle[0];
  if (kind) return kind;
  return category === 'otros' ? 'Evento' : eventCategoryLabel('es', category);
}

export function storyLabel(event: Pick<PosterEvent, 'title' | 'genre' | 'categories'>): StoryLabel {
  const title = cleanDescription(event.title)
    // The story's face has no emoji, and "★" in a title is only decoration.
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}★☆]/gu, ' ')
    // "Tosca | 2027": the year is the season, not part of the name.
    .replace(/\s*\|\s*20\d\d\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return { title, kind: eventKind(event) };
}
