// Architectural guarantee for the homepage: no event twice, no category twice.
//
// The product rule — everything the homepage shows is a different event, and
// those events come from different categories — is enforced here, in one pure
// function, and every block on the page routes its events through it. That is
// what bakes the rule into the page's architecture: a block cannot put a repeat
// on screen without going around this function on purpose.
//
// "A different event" is not the same as "a different row". The aggregator
// keeps one listing per artist per venue per night, so a single run arrives as
// several rows that a reader sees as one event — "La Sole @ Teatro Nescafé de
// las Artes" and "La Sole @ Palermo Café" carry the same poster and the same
// name. Categories do not save us either: those two rows were filed under
// `obra-de-teatro` and `otros`, which is exactly how they ended up in two
// different slots of the same mosaic. `eventIdentityKeys` is what collapses
// them back into one tile.

import { kindsOf } from '@/lib/taxonomy';

export interface MosaicEvent {
  id: string;
  title: string;
  imageUrl?: string | null;
  categories: string[];
}

/** A listing with no category still occupies one — the tiles label it so. */
const UNCATEGORIZED = 'otros';

/** Case, accents and punctuation are not what tells two events apart. */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Every key under which this listing counts as already shown. Two listings are
 * the same event when any one key matches: the same row, the same title, the
 * same poster, or the same billing in an "Artist @ Venue" title — the shape
 * every imported tour date has, one row per night.
 */
export function eventIdentityKeys(event: MosaicEvent): string[] {
  const keys = [`id:${event.id}`];

  const title = fold(event.title);
  if (title) keys.push(`title:${title}`);

  const [billing, venue] = event.title.split(/\s+@\s+/);
  const billed = venue ? fold(billing) : '';
  if (billed) keys.push(`billing:${billed}`);

  if (event.imageUrl) keys.push(`image:${event.imageUrl}`);

  return keys;
}

function categoriesOf(event: MosaicEvent): string[] {
  // Kinds only: a film and a talk that are both in English are two different
  // evenings, and one must not keep the other off the page.
  const kinds = kindsOf(event.categories);
  return kinds.length > 0 ? kinds : [UNCATEGORIZED];
}

export interface SelectMosaicOptions {
  /** How many tiles the block has to fill. */
  limit: number;
  /** Events already on the page — their identities and categories are spent. */
  taken?: MosaicEvent[];
}

/**
 * Pick `limit` events for a homepage block: never one the page already shows,
 * and a category of its own for every event as far as the listings allow.
 */
export function selectMosaicEvents<T extends MosaicEvent>(
  items: T[],
  { limit, taken = [] }: SelectMosaicOptions
): T[] {
  const seen = new Set(taken.flatMap(eventIdentityKeys));
  const used = new Set(taken.flatMap(categoriesOf));
  const picked: T[] = [];
  const deferred: T[] = [];

  const isRepeat = (item: T) => eventIdentityKeys(item).some((key) => seen.has(key));
  const admit = (item: T) => {
    for (const key of eventIdentityKeys(item)) seen.add(key);
    for (const category of categoriesOf(item)) used.add(category);
    picked.push(item);
  };

  for (const item of items) {
    if (picked.length >= limit) return picked;
    if (isRepeat(item)) continue;
    // An event counts for every category it claims, so admitting one takes all
    // of them off the board — otherwise a two-category event opens the door to
    // a second tile of a category already on screen.
    if (categoriesOf(item).some((category) => used.has(category))) {
      deferred.push(item);
      continue;
    }
    admit(item);
  }

  // Categories run out before the slots do (most listings are `otros`), and a
  // mosaic with holes in it is worse than a repeated category. Close the gap
  // with the deferred events that overlap what is on screen the least — still
  // never the same event twice, which is the part that has to hold.
  const byOverlap = deferred
    .map((item, order) => ({
      item,
      order,
      overlap: categoriesOf(item).filter((category) => used.has(category)).length,
    }))
    .sort((a, b) => (a.overlap !== b.overlap ? a.overlap - b.overlap : a.order - b.order));

  for (const { item } of byOverlap) {
    if (picked.length >= limit) break;
    if (isRepeat(item)) continue;
    admit(item);
  }

  return picked;
}
