import { prisma } from '@/lib/prisma';
import { cachedListing } from '@/lib/data/cache';
import { getAllUpcomingShows, type ListedShow } from '@/lib/data/shows';
import {
  canonicalPlaceSlug,
  groupPlaces,
  placeDirectory,
  placeOf,
  type DirectoryVenue,
  type Place,
  type PlaceRef,
} from '@/lib/places';

// The place pages' data: which places there are, and what each has coming up.
// See src/lib/places.ts for how a listing's place is worked out.
//
// Two cached reads sit behind everything here — the whole upcoming catalogue
// and the list of venues — and the grouping is done in memory on top of them.
// A place page, the index and the sitemap all ask the same question, so they
// all share those two reads.

async function loadVenueDirectory(): Promise<DirectoryVenue[]> {
  return prisma.theater.findMany({
    where: { isActive: true },
    select: { slug: true, name: true, website: true, categories: true },
    orderBy: [{ name: 'asc' }],
  });
}

const getVenueDirectory = cachedListing('venue-directory', loadVenueDirectory);

export type ListedPlace = Place<ListedShow>;

/** Every place with something coming up, busiest first. */
export async function getPlaces(): Promise<ListedPlace[]> {
  const [shows, venues] = await Promise.all([getAllUpcomingShows(), getVenueDirectory()]);
  return groupPlaces(shows, placeDirectory(venues));
}

/**
 * One place, or null when the slug names nothing.
 *
 * A venue we read directly has a page even on a week it has nothing on — it is
 * a real place, and its address should not come and go with its programme. A
 * place known only from a platform's listings exists for as long as it has one.
 */
export async function getPlace(slug: string): Promise<ListedPlace | null> {
  const [places, venues] = await Promise.all([getPlaces(), getVenueDirectory()]);
  const found = places.find((place) => place.slug === slug);
  if (found) return found;

  const venue = placeDirectory(venues).venues.get(slug);
  return venue
    ? { slug, name: venue.name, comuna: null, website: venue.website || null, shows: [] }
    : null;
}

/** The place a listing's own page should link to, filed under its real slug. */
export async function getPlaceRef(
  show: Pick<ListedShow, 'venue' | 'theater'>
): Promise<PlaceRef | null> {
  const ref = placeOf(show);
  if (!ref) return null;
  const directory = placeDirectory(await getVenueDirectory());
  const slug = canonicalPlaceSlug(ref.slug, directory);
  return { ...ref, slug, name: directory.venues.get(slug)?.name ?? ref.name };
}
