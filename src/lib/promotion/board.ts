import { prisma } from '@/lib/prisma';
import { BLOCKING_PLACEMENT_STATUSES } from '@/lib/promotion/availability';

// The admin promotions board: the homepage mosaic seen as a schedule. One
// entry per mosaic slot, carrying the bookings that still matter — the one
// running now and everything queued behind it. Past windows are history and
// live under "Promotion orders" instead.

export type BoardPlacement = {
  id: string;
  eventId: string;
  eventTitle: string;
  coverImage: string | null;
  /** ISO-8601 UTC; the browser renders it in the reader's zone. */
  startAt: string;
  endAt: string;
  status: string;
  /** On screen right now (window covers this render). */
  live: boolean;
  /** Bought through checkout — only moderation may unbook it. */
  paid: boolean;
};

export type BoardSlot = {
  position: number;
  /** null when this mosaic slot has no tile to sell (see HOMEPAGE_TILES). */
  tileId: string | null;
  name: string;
  hourlyPriceClp: number | null;
  placements: BoardPlacement[];
};

/**
 * One slot per mosaic position, in mosaic order. `slotCount` is how many tiles
 * the homepage grid draws; positions beyond the seeded HomepageTile rows come
 * back with `tileId: null` so the board still mirrors the full grid while
 * making clear which slots cannot be booked.
 */
export async function getTileBoard(slotCount: number): Promise<BoardSlot[]> {
  const now = new Date();

  const [tiles, placements] = await Promise.all([
    prisma.homepageTile.findMany({ orderBy: { position: 'asc' } }),
    prisma.homepageTilePlacement.findMany({
      where: { status: { in: BLOCKING_PLACEMENT_STATUSES }, endAt: { gt: now } },
      include: {
        tile: { select: { position: true } },
        event: { select: { id: true, title: true, coverImage: true } },
        orderItem: { select: { id: true } },
      },
      orderBy: { startAt: 'asc' },
    }),
  ]);

  const byPosition = new Map<number, BoardPlacement[]>();
  for (const placement of placements) {
    const list = byPosition.get(placement.tile.position) ?? [];
    list.push({
      id: placement.id,
      eventId: placement.event.id,
      eventTitle: placement.event.title,
      coverImage: placement.event.coverImage || null,
      startAt: placement.startAt.toISOString(),
      endAt: placement.endAt.toISOString(),
      status: placement.status,
      live: placement.startAt <= now && placement.endAt > now,
      paid: placement.orderItem !== null,
    });
    byPosition.set(placement.tile.position, list);
  }

  const tileByPosition = new Map(tiles.map((tile) => [tile.position, tile]));

  return Array.from({ length: slotCount }, (_, i) => {
    const position = i + 1;
    const tile = tileByPosition.get(position);
    return {
      position,
      tileId: tile && tile.isActive ? tile.id : null,
      name: tile?.name ?? `Slot ${position}`,
      hourlyPriceClp: tile?.hourlyPriceClp ?? null,
      placements: byPosition.get(position) ?? [],
    };
  });
}
