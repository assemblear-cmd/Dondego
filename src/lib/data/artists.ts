import { groupArtists, isDateAhead, type Artist } from '@/lib/artists';
import { getAllUpcomingShows, type ListedShow } from '@/lib/data/shows';

// The artist pages' data: who has something coming up, and what. See
// src/lib/artists.ts for how a listing's artist is worked out.
//
// Everything here stands on the one cached read of the upcoming catalogue that
// the place pages and the sitemap already share; the grouping is done in
// memory on top of it, so an artist page costs no query of its own.

export type ListedArtist = Artist<ListedShow>;

/**
 * Every artist with a date coming up, the one with most dates first.
 *
 * The catalogue is kept for a day, so a concert in it may have been and gone;
 * those are left out here, or a page would call last night the next date.
 */
export async function getArtists(now: Date = new Date()): Promise<ListedArtist[]> {
  const shows = await getAllUpcomingShows();
  return groupArtists(shows.filter((show) => isDateAhead(show, now)));
}

/**
 * One artist, or null when the slug names nobody with a date ahead.
 *
 * Unlike a venue, an artist is known only from the listings: once the last
 * date has passed there is nothing left to say under the name, and the page
 * goes until the next tour is announced.
 */
export async function getArtist(slug: string): Promise<ListedArtist | null> {
  return (await getArtists()).find((artist) => artist.slug === slug) ?? null;
}
