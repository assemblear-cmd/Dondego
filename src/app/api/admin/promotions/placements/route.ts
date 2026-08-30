import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireAdmin } from '@/lib/authz';
import { revalidateListings } from '@/lib/data/cache';
import { adminTilePlacementSchema } from '@/lib/organizer/validation';
import { tileConflictExists } from '@/lib/promotion/availability';
import { parseEventRef } from '@/lib/promotion/eventRef';
import { MAX_PLACEMENT_HOURS } from '@/lib/promotion/pricing';

// Admin-scheduled homepage tile placements: the promotions board puts an event
// on a mosaic position for a window, without an order or a payment. These are
// house placements — prices are stored as zero so nothing here can be mistaken
// for revenue; paid placements still come in through /api/promotions/checkout.

const MS_PER_HOUR = 60 * 60 * 1000;

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();

    const parsed = adminTilePlacementSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid placement.');
    }
    const { position, eventRef } = parsed.data;

    const startAt = new Date(parsed.data.startAt);
    const endAt = new Date(parsed.data.endAt);
    if (isNaN(startAt.getTime()) || isNaN(endAt.getTime())) {
      throw new ApiError(400, 'Invalid placement dates.');
    }
    if (endAt <= startAt) throw new ApiError(400, 'The placement must end after it starts.');
    const durationMs = endAt.getTime() - startAt.getTime();
    if (durationMs > MAX_PLACEMENT_HOURS * MS_PER_HOUR) {
      throw new ApiError(400, `A placement cannot run longer than ${MAX_PLACEMENT_HOURS} hours.`);
    }

    const eventId = parseEventRef(eventRef);
    if (!eventId) throw new ApiError(400, 'Not an event link. Paste a /events/<id> URL.');

    const event = await prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, organizerId: true, status: true, isPublished: true },
    });
    if (!event) throw new ApiError(404, 'No event with that link.');
    // getActivePromotedTiles skips unpublished events, so booking one would
    // hold the slot and show nothing. Refuse instead of failing silently.
    if (event.status !== 'PUBLISHED' || !event.isPublished) {
      throw new ApiError(400, 'Publish the event before giving it a homepage tile.');
    }

    const tile = await prisma.homepageTile.findUnique({ where: { position } });
    if (!tile || !tile.isActive) throw new ApiError(404, 'No bookable tile at that position.');

    const now = new Date();
    // `hours` is informational for house placements (nothing is priced off it),
    // but the column is required and a sub-hour window still counts as one.
    const hours = Math.max(1, Math.round(durationMs / MS_PER_HOUR));

    const placement = await prisma.$transaction(async (tx) => {
      // Same locking discipline as the paid path: lock the tile row so two
      // admins scheduling the same position serialize instead of double-booking.
      await tx.$queryRaw`SELECT id FROM "HomepageTile" WHERE id = ${tile.id} FOR UPDATE`;
      if (await tileConflictExists(tx, tile.id, startAt, endAt)) {
        throw new ApiError(409, 'This position is already booked for an overlapping period.');
      }

      return tx.homepageTilePlacement.create({
        data: {
          tileId: tile.id,
          eventId: event.id,
          organizerId: event.organizerId,
          startAt,
          endAt,
          hours,
          basePriceClp: 0,
          discountPct: 0,
          totalPriceClp: 0,
          status: startAt <= now && endAt > now ? 'LIVE' : 'APPROVED',
          adminNotes: 'Scheduled by admin from the promotions board.',
        },
        select: { id: true, status: true },
      });
    });

    // The mosaic reads its promoted tiles from a cache of its own, so a
    // placement scheduled to start now would otherwise take up to a minute to
    // appear on the homepage.
    revalidateListings();

    return NextResponse.json({ ok: true, placement }, { status: 201 });
  } catch (error) {
    return errorHandler(error);
  }
}
