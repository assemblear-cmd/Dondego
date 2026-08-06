import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireAdmin } from '@/lib/authz';
import { parseEventRef } from '@/lib/promotion/eventRef';

// Resolves the link an admin pasted into the promotions board so the form can
// show which event it is about to schedule *before* the placement is saved —
// a mistyped id should be visible as "not found", not as an empty tile a week
// later.

export async function GET(req: NextRequest) {
  try {
    await requireAdmin();

    const ref = req.nextUrl.searchParams.get('ref') ?? '';
    const eventId = parseEventRef(ref);
    if (!eventId) throw new ApiError(400, 'Not an event link. Paste a /events/<id> URL.');

    const event = await prisma.event.findUnique({
      where: { id: eventId },
      select: {
        id: true,
        title: true,
        coverImage: true,
        venue: true,
        startsAt: true,
        status: true,
        isPublished: true,
      },
    });
    if (!event) throw new ApiError(404, 'No event with that link.');

    return NextResponse.json({
      id: event.id,
      title: event.title,
      coverImage: event.coverImage || null,
      venue: event.venue,
      startsAt: event.startsAt.toISOString(),
      // The homepage only ever renders published events, so an unpublished one
      // would occupy the slot without showing anything.
      published: event.status === 'PUBLISHED' && event.isPublished,
    });
  } catch (error) {
    return errorHandler(error);
  }
}
