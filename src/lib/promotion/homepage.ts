import { prisma } from '@/lib/prisma';
import { NOW_REVALIDATE_SECONDS, cachedListing } from '@/lib/data/cache';

export type PromotedTile = {
  position: number;
  eventId: string;
  title: string;
  coverImage: string;
  venue: string;
  /** The organization running the event, credited on the tile like any other. */
  organizer: string | null;
};

/**
 * Approved/live paid placements whose window covers "now", keyed by tile
 * position (1..7). The homepage mosaic overlays these on its grid; positions
 * without an active placement keep their normal aggregator content. The event
 * must still be published — an unpublished event never advertises.
 */
async function loadActivePromotedTiles(): Promise<PromotedTile[]> {
  const now = new Date();
  const placements = await prisma.homepageTilePlacement.findMany({
    where: {
      status: { in: ['APPROVED', 'LIVE'] },
      startAt: { lte: now },
      endAt: { gt: now },
      event: { status: 'PUBLISHED', isPublished: true },
    },
    include: {
      tile: { select: { position: true } },
      event: {
        select: {
          id: true,
          title: true,
          coverImage: true,
          venue: true,
          organization: { select: { name: true } },
          organizer: { select: { name: true } },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  // `createdAt` order is what decides a contested position, so the first tile
  // for a position wins and later ones are dropped here rather than in the Map.
  const seen = new Set<number>();
  const tiles: PromotedTile[] = [];
  for (const placement of placements) {
    if (seen.has(placement.tile.position)) continue;
    seen.add(placement.tile.position);
    tiles.push({
      position: placement.tile.position,
      eventId: placement.event.id,
      title: placement.event.title,
      coverImage: placement.event.coverImage,
      venue: placement.event.venue,
      organizer:
        placement.event.organization?.name?.trim() || placement.event.organizer?.name?.trim() || null,
    });
  }
  return tiles;
}

// A page is kept no longer than the shortest-lived thing it read, so this window
// is the homepage's own. At one minute it rendered the homepage 1 440 times a
// day for placements nobody had booked. Booking, moving or ending one drops the
// listings at once; only a start time set in advance waits for the hour.
const cachedPromotedTiles = cachedListing('promoted-tiles', loadActivePromotedTiles, {
  revalidate: NOW_REVALIDATE_SECONDS,
});

export async function getActivePromotedTiles(): Promise<Map<number, PromotedTile>> {
  // The Map is rebuilt on this side of the cache: a Map does not survive the
  // data cache's serialization, and it would come back as `{}`.
  return new Map((await cachedPromotedTiles()).map((tile) => [tile.position, tile]));
}
