import { prisma } from '@/lib/prisma';
import { isNativeListedShow } from '@/lib/mobile/events';
import { isEventCategory, type ListedShow } from '@/lib/data/shows';
import { normalizeEventCategories } from '@/lib/taxonomy';

// Web-side helpers around the EventLike table. Like targets use the mobile
// wire-id form ("event_<id>" native organizer event | "show_<id>" scraped
// show) — the same keys /api/v1/me/likes reads and writes, so the web hearts
// and the Android app are one store, not two.

export function nativeLikeKey(eventId: string): string {
  return `event_${eventId}`;
}

export function scrapedLikeKey(showId: string): string {
  return `show_${showId}`;
}

/**
 * The like key for a row of the public listing. Native organizer events enter
 * ListedShow with their Event id and an internal /events/ link, scraped ones
 * with their Show id — the same split mobileEventSummary() encodes, kept in
 * one place so a heart on a tile and a heart in the app mean the same row.
 */
export function listedShowLikeKey(show: Pick<ListedShow, 'id' | 'sourceUrl'>): string {
  return isNativeListedShow(show) ? nativeLikeKey(show.id) : scrapedLikeKey(show.id);
}

/** Every like key of a user, for marking hearts on server-rendered lists. */
export async function getLikedKeys(userId: string | null | undefined): Promise<Set<string>> {
  if (!userId) return new Set();
  const likes = await prisma.eventLike.findMany({
    where: { userId },
    select: { targetKey: true },
  });
  return new Set(likes.map((like) => like.targetKey));
}

export type SavedLikeItem = {
  key: string;
  kind: 'native' | 'scraped';
  title: string;
  startsAt: Date | null;
  venueName: string | null;
  /** Internal path for native events, external source URL for scraped shows. */
  href: string;
  imageUrl: string | null;
  /** Controlled category slugs, for the poster tile's fallback glyph. */
  categories: string[];
};

/**
 * The user's liked items resolved to displayable rows (newest like first).
 * A like whose target has since been deleted — or a scraped show that lost its
 * direct link — resolves to nothing to open, so it is skipped rather than
 * rendered as a tile that goes nowhere.
 */
export async function getSavedItems(userId: string): Promise<SavedLikeItem[]> {
  const likes = await prisma.eventLike.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: { targetKey: true },
  });

  const eventIds: string[] = [];
  const showIds: string[] = [];
  for (const { targetKey } of likes) {
    if (targetKey.startsWith('event_')) eventIds.push(targetKey.slice('event_'.length));
    else if (targetKey.startsWith('show_')) showIds.push(targetKey.slice('show_'.length));
  }

  const [events, shows] = await Promise.all([
    eventIds.length
      ? prisma.event.findMany({
          where: { id: { in: eventIds } },
          select: {
            id: true,
            title: true,
            startsAt: true,
            venue: true,
            category: true,
            coverImage: true,
          },
        })
      : Promise.resolve([]),
    showIds.length
      ? prisma.show.findMany({
          where: { id: { in: showIds } },
          select: {
            id: true,
            title: true,
            startsAt: true,
            venue: true,
            categories: true,
            sourceUrl: true,
            imageUrl: true,
            theater: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const eventById = new Map(events.map((event) => [event.id, event]));
  const showById = new Map(shows.map((show) => [show.id, show]));

  // Walk the likes, not the query results, so the list keeps like order.
  const items: SavedLikeItem[] = [];
  for (const { targetKey } of likes) {
    if (targetKey.startsWith('event_')) {
      const event = eventById.get(targetKey.slice('event_'.length));
      if (!event) continue;
      items.push({
        key: targetKey,
        kind: 'native',
        title: event.title,
        startsAt: event.startsAt,
        venueName: event.venue,
        href: `/events/${event.id}`,
        imageUrl: event.coverImage || null,
        // Organizer events predate the controlled vocabulary, so a legacy or
        // free-form label is normalized here — the saved tile only needs it to
        // pick a fallback glyph when the event has no artwork.
        categories: isEventCategory(event.category)
          ? [event.category]
          : normalizeEventCategories(event.category),
      });
    } else if (targetKey.startsWith('show_')) {
      const show = showById.get(targetKey.slice('show_'.length));
      if (!show?.sourceUrl) continue;
      items.push({
        key: targetKey,
        kind: 'scraped',
        title: show.title,
        startsAt: show.startsAt,
        venueName: show.venue ?? show.theater.name,
        href: show.sourceUrl,
        imageUrl: show.imageUrl,
        categories: show.categories,
      });
    }
  }

  return items;
}
