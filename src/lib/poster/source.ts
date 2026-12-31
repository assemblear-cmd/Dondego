import { prisma } from '@/lib/prisma';
import { absoluteUrl } from '@/lib/seo';
import { renderableCoverImage } from '@/lib/cover-image';
import type { PosterEvent } from '@/lib/poster/event';

// Reading a poster event back out of the database.
//
// Two tables feed the posters: `Show` (scraped listings) and `Event` (native
// DondeGO events). Both collapse into the same `PosterEvent`, and they do it
// in exactly one place so the Telegram channel and the Instagram account can
// never end up describing the same event differently.

export const SHOW_POSTER_SELECT = {
  id: true,
  title: true,
  description: true,
  startsAt: true,
  venue: true,
  imageUrl: true,
  sourceUrl: true,
  priceText: true,
  category: true,
  categories: true,
  theater: { select: { name: true, city: true } },
};

export const EVENT_POSTER_SELECT = {
  id: true,
  title: true,
  description: true,
  shortDescription: true,
  startsAt: true,
  venue: true,
  city: true,
  coverImage: true,
  category: true,
};

export type ShowPosterRow = {
  id: string;
  title: string;
  description: string | null;
  startsAt: Date | null;
  venue: string | null;
  imageUrl: string | null;
  sourceUrl: string | null;
  priceText: string | null;
  category?: string | null;
  categories: string[];
  theater: { name: string; city: string };
};

export type EventPosterRow = {
  id: string;
  title: string;
  description: string;
  shortDescription: string | null;
  startsAt: Date;
  venue: string;
  city: string;
  coverImage: string;
  category: string;
};

/**
 * "Ano nuevo" for "año nuevo". Some sources drop the tilde from their titles,
 * and what is left is a different and embarrassing word to publish.
 */
export function withTilde(title: string): string {
  return title.replace(/\ba(n)o(?=\s+nuevo\b)/gi, (word, n) => word.replace(n, n === 'N' ? 'Ñ' : 'ñ'));
}

export function showToPosterEvent(row: ShowPosterRow): PosterEvent {
  return {
    source: 'show',
    id: row.id,
    title: withTilde(row.title),
    // `venue` is the room ("Sala de cine"); the theater is the place a reader
    // recognises, so the room only qualifies it.
    venue:
      row.venue && row.venue !== row.theater.name
        ? `${row.theater.name} — ${row.venue}`
        : row.theater.name,
    city: row.theater.city,
    startsAt: row.startsAt,
    description: row.description,
    // A poster is composed from the image, so an address only the source could
    // resolve is no image at all — `isPublishable` drops the listing instead of
    // handing Telegram a URL it cannot fetch.
    imageUrl: renderableCoverImage(row.imageUrl),
    ticketUrl: row.sourceUrl ?? '',
    priceText: row.priceText,
    categories: row.categories,
    genre: row.category,
  };
}

export function eventToPosterEvent(row: EventPosterRow): PosterEvent {
  return {
    source: 'event',
    id: row.id,
    title: row.title,
    venue: row.venue,
    city: row.city,
    startsAt: row.startsAt,
    description: row.shortDescription?.trim() || row.description,
    fullDescription: row.description,
    imageUrl: row.coverImage,
    // Native events sell on the site, so the direct ticket link is the event page.
    ticketUrl: absoluteUrl(`/events/${row.id}`),
    priceText: null,
    categories: [row.category],
  };
}

/**
 * One event by the identity a post was recorded under. Returns null when the
 * row is gone — an event that has already happened is deleted by the cleanup
 * job, while the post log that points at it deliberately outlives it.
 */
export async function loadPosterEvent(
  source: string,
  id: string
): Promise<PosterEvent | null> {
  if (source === 'show') {
    const row = await prisma.show.findUnique({ where: { id }, select: SHOW_POSTER_SELECT });
    return row ? showToPosterEvent(row) : null;
  }
  if (source === 'event') {
    const row = await prisma.event.findUnique({ where: { id }, select: EVENT_POSTER_SELECT });
    return row ? eventToPosterEvent(row) : null;
  }
  return null;
}
