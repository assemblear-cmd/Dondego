import { prisma } from '@/lib/prisma';
import { cachedListing } from '@/lib/data/cache';
import { getAllUpcomingShows, getShowsForDate, type ListedShow } from '@/lib/data/shows';
import { comunaFromText, placeComuna } from '@/lib/comunas';
import {
  canonicalPlaceSlug,
  groupPlaces,
  placeDirectory,
  placeOf,
  splitVenue,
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

/**
 * What one place has on a given day, runs included. Read from the day's own
 * listing, so a venue's page and that day of the calendar cannot disagree —
 * and a concert that began an hour ago is still tonight's.
 */
export async function getPlaceShowsForDate(slug: string, dateKey: string): Promise<ListedShow[]> {
  const [shows, venues] = await Promise.all([getShowsForDate(dateKey), getVenueDirectory()]);
  const directory = placeDirectory(venues);
  return shows.filter((show) => {
    const ref = placeOf(show);
    return ref != null && canonicalPlaceSlug(ref.slug, directory) === slug;
  });
}

/** With no place to speak of, the venue may be the comuna itself: "Providencia",
 *  or "Por confirmar - Ñuñoa". */
function comunaOfVenue(venue: string | null): string | null {
  if (!venue) return null;
  const { name, comuna } = splitVenue(venue);
  return comunaFromText(comuna) ?? comunaFromText(name);
}

/**
 * A way to ask which comuna a listing is in (its slug, or null when nothing
 * says). Built once from the two cached reads and then asked per listing, so
 * narrowing a whole day to one comuna costs no query of its own.
 *
 * A listing's own word comes first — the "- Providencia" a platform prints
 * after the venue. Failing that it is in the comuna of the place it happens
 * at, which is how a show the GAM publishes itself, with no address on it,
 * still turns up under Santiago Centro.
 */
export async function getComunaResolver(): Promise<
  (show: Pick<ListedShow, 'venue' | 'theater'>) => string | null
> {
  const [places, venues] = await Promise.all([getPlaces(), getVenueDirectory()]);
  const directory = placeDirectory(venues);
  const byPlace = new Map(places.map((place) => [place.slug, placeComuna(place)]));

  return (show) => {
    const ref = placeOf(show);
    if (!ref) return comunaOfVenue(show.venue);
    const slug = canonicalPlaceSlug(ref.slug, directory);
    return (
      comunaFromText(ref.comuna) ??
      byPlace.get(slug) ??
      // A run already under way is on today's page without being "upcoming",
      // so its place may not be among the ones grouped above.
      placeComuna({ slug, name: directory.venues.get(slug)?.name ?? ref.name })
    );
  };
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

/**
 * The comuna of one listing, for its own page. `getComunaResolver` without the
 * catalogue: that one also learns a venue's comuna from its other listings, and
 * reads all of them to do it, which is too much for each of a thousand pages.
 * What this one gives up is that lesson: such a venue has no comuna here.
 */
export async function getShowComuna(
  show: Pick<ListedShow, 'venue' | 'theater'>
): Promise<string | null> {
  const ref = await getPlaceRef(show);
  if (!ref) return comunaOfVenue(show.venue);
  return comunaFromText(ref.comuna) ?? placeComuna(ref);
}
