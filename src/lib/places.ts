import { RM_COMUNAS } from '@/lib/scrapers/region';
import { showSlug } from '@/lib/show-slug';

// The place an event happens at, as a page of its own: /lugares/<slug>.
//
// "Cartelera Teatro Caupolicán" is a search with a venue's name in it and
// little competition, and the site already knows the answer — it just had no
// address for it. The difficulty is that "where" is recorded two ways:
//
//   - A venue we read directly (GAM, the Municipal) is a Theater row. Every
//     show under it is at that house, and `Show.venue` is only the hall inside.
//   - A ticketing platform is a Theater row too (PuntoTicket, Ticketplus), but
//     it is not a place. Its shows say where they are in `Show.venue`, in the
//     source's own spelling: "Teatro Caupolicán - Santiago Centro".
//
// Most of the catalogue arrives the second way, so a place is worked out per
// show here and the two kinds are folded together: a platform's "GAM" and the
// GAM we read ourselves are one page. Nothing is stored; like the show slugs,
// the address is recomputed from the name each time.

/** Location categories that mark a source as a platform rather than a place. */
export const AGGREGATOR_CATEGORIES: readonly string[] = ['ticketera', 'plataforma-cultural'];

export function isAggregator(categories: readonly string[] | undefined): boolean {
  return (categories ?? []).some((category) => AGGREGATOR_CATEGORIES.includes(category));
}

/** Lowercase, accents removed, punctuation flattened to single spaces. */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const COMUNAS = new Set([...RM_COMUNAS, 'santiago centro']);

/** What a source writes when it does not know, or when there is no room at all. */
const NOT_A_PLACE =
  /^(online|virtual|streaming|chile|n a)$|\b(tba|tbc|por (confirmar|definir|anunciar))\b/;

/**
 * A venue as the ticketing platforms print it, taken apart: "Teatro Caupolicán
 * - Santiago Centro" is the theatre and its comuna. Only a tail that really is
 * a comuna is cut off, so "Matucana 100 - Sala 2" stays whole.
 */
export function splitVenue(raw: string): { name: string; comuna: string | null } {
  const text = raw.replace(/\s+/g, ' ').trim();
  const cut = text.lastIndexOf(' - ');
  if (cut > 0) {
    const tail = text.slice(cut + 3).trim();
    if (COMUNAS.has(fold(tail))) return { name: text.slice(0, cut).trim(), comuna: tail };
  }
  return { name: text, comuna: null };
}

export type PlaceRef = { slug: string; name: string; comuna: string | null };

/** The fields of a listing that say where it is. */
export type PlaceShow = {
  id: string;
  title: string;
  startsAt: Date | null;
  venue: string | null;
  theater: { name: string; slug?: string | null; categories?: string[] };
};

/**
 * Where a listing happens, or null when it does not say: a platform's row with
 * no venue, or one whose venue is a comuna, a city or "por confirmar".
 */
export function placeOf(show: Pick<PlaceShow, 'venue' | 'theater'>): PlaceRef | null {
  // A venue we read directly: the house is the place, whatever hall it names.
  if (show.theater.slug && !isAggregator(show.theater.categories)) {
    return { slug: show.theater.slug, name: show.theater.name, comuna: null };
  }
  if (!show.venue) return null;

  const { name, comuna } = splitVenue(show.venue);
  const folded = fold(name);
  const slug = showSlug(name);
  if (slug.length < 3 || NOT_A_PLACE.test(folded) || COMUNAS.has(folded)) return null;
  return { slug, name, comuna };
}

/** A venue the site reads directly, as far as a place page needs to know it. */
export type DirectoryVenue = {
  slug: string;
  name: string;
  website: string | null;
  categories: string[];
};

export type PlaceDirectory = {
  /** The venues that are places, by their own slug. */
  venues: Map<string, DirectoryVenue>;
  /** A venue's name as a slug → the slug it is actually filed under. */
  aliases: Map<string, string>;
};

export function placeDirectory(venues: readonly DirectoryVenue[]): PlaceDirectory {
  const places = venues.filter((venue) => !isAggregator(venue.categories));
  return {
    venues: new Map(places.map((venue) => [venue.slug, venue])),
    aliases: new Map(places.map((venue) => [showSlug(venue.name), venue.slug])),
  };
}

/**
 * The slug a place is filed under. A platform's spelling of a venue we also
 * read directly — by its slug ("gam") or by its full name — is that venue.
 */
export function canonicalPlaceSlug(slug: string, directory: PlaceDirectory): string {
  return directory.venues.has(slug) ? slug : (directory.aliases.get(slug) ?? slug);
}

export type Place<T> = {
  slug: string;
  name: string;
  comuna: string | null;
  /** The venue's own site, for the ones we read directly. */
  website: string | null;
  shows: T[];
};

function mostCommon(counts: Map<string, number>): string | null {
  let best: string | null = null;
  let bestCount = 0;
  counts.forEach((count, value) => {
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  });
  return best;
}

function bump(counts: Map<string, number>, value: string | null): void {
  if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
}

/**
 * Every place the given listings happen at, busiest first.
 *
 * The same night is often listed twice — once by the venue and once by the
 * platform selling it. On a venue's page that is one event, so a second row
 * with the same title at the same instant is dropped; the venue's own row is
 * the one kept, since it is read first.
 */
export function groupPlaces<T extends PlaceShow>(
  shows: readonly T[],
  directory: PlaceDirectory
): Place<T>[] {
  type Bucket = {
    names: Map<string, number>;
    comunas: Map<string, number>;
    seen: Set<string>;
    shows: T[];
  };
  const buckets = new Map<string, Bucket>();

  const ownFirst = [...shows].sort(
    (a, b) => Number(isAggregator(a.theater.categories)) - Number(isAggregator(b.theater.categories))
  );
  for (const show of ownFirst) {
    const ref = placeOf(show);
    if (!ref) continue;
    const slug = canonicalPlaceSlug(ref.slug, directory);
    const bucket: Bucket = buckets.get(slug) ?? {
      names: new Map(),
      comunas: new Map(),
      seen: new Set(),
      shows: [],
    };
    buckets.set(slug, bucket);
    bump(bucket.names, ref.name);
    bump(bucket.comunas, ref.comuna);

    const night = `${fold(show.title)}|${show.startsAt?.getTime() ?? show.id}`;
    if (bucket.seen.has(night)) continue;
    bucket.seen.add(night);
    bucket.shows.push(show);
  }

  const places: Place<T>[] = [];
  buckets.forEach((bucket, slug) => {
    const venue = directory.venues.get(slug);
    places.push({
      slug,
      name: venue?.name ?? mostCommon(bucket.names) ?? slug,
      comuna: mostCommon(bucket.comunas),
      website: venue?.website || null,
      shows: bucket.shows.sort(
        (a, b) =>
          (a.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER) -
          (b.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER)
      ),
    });
  });

  return places.sort(
    (a, b) => b.shows.length - a.shows.length || a.name.localeCompare(b.name, 'es')
  );
}

/** The address of a place's page. */
export function placePath(slug: string): string {
  return `/lugares/${slug}`;
}
