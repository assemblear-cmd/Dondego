import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireOrganizer, requireEventOwnership } from '@/lib/authz';
import { revalidateListings } from '@/lib/data/cache';
import { organizerEventUpdateSchema } from '@/lib/organizer/validation';
import { eventHasHistory } from '@/lib/organizer/event-deletion';
import { isEventEditable } from '@/lib/event-status';

// Organizer edits are only allowed while the event is DRAFT or REJECTED;
// anything after submission is admin territory.

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await requireOrganizer();
    const event = await requireEventOwnership(params.id, user);

    if (!isEventEditable(event.status)) {
      throw new ApiError(400, `Events in status ${event.status} cannot be edited.`);
    }

    const parsed = organizerEventUpdateSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Validation error.');
    }
    const data = parsed.data;

    const startsAt = data.startsAt ? new Date(data.startsAt) : event.startsAt;
    const endsAt = data.endsAt ? new Date(data.endsAt) : event.endsAt;
    if (isNaN(startsAt.getTime()) || isNaN(endsAt.getTime()) || endsAt <= startsAt) {
      throw new ApiError(400, 'End date must be after start date.');
    }

    const updated = await prisma.event.update({
      where: { id: event.id },
      data: {
        ...(data.title !== undefined && data.title !== '' && { title: data.title }),
        ...(data.shortDescription !== undefined && {
          shortDescription: data.shortDescription || null,
        }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.category !== undefined && { category: data.category }),
        ...(data.venue !== undefined && { venue: data.venue }),
        ...(data.address !== undefined && { address: data.address }),
        ...(data.city !== undefined && data.city !== '' && { city: data.city }),
        startsAt,
        endsAt,
        // An empty value clears the poster back to the black title card, so
        // "remove the image" is a thing the organizer can actually do.
        ...(data.coverImage !== undefined && { coverImage: data.coverImage }),
        ...(data.eventType !== undefined && { isFree: data.eventType === 'free' }),
        ...(data.rules !== undefined && { rules: data.rules || null }),
        ...(data.contactName !== undefined && { contactName: data.contactName || null }),
        ...(data.contactEmail !== undefined && { contactEmail: data.contactEmail || null }),
        ...(data.contactPhone !== undefined && { contactPhone: data.contactPhone || null }),
      },
    });

    return NextResponse.json({ event: { id: updated.id, status: updated.status } });
  } catch (error) {
    return errorHandler(error);
  }
}

// Only events with no history can be deleted — see `eventHasHistory` for what
// counts and why. Everything else is archived or cancelled instead.
export async function DELETE(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await requireOrganizer();
    const event = await requireEventOwnership(params.id, user);

    if (await eventHasHistory(event.id)) {
      throw new ApiError(
        400,
        'This event has tickets, orders or paid promotion attached and cannot be deleted. Cancel or archive it instead.'
      );
    }

    try {
      await prisma.event.delete({ where: { id: event.id } });
    } catch (error) {
      // A sale can land between the counts above and this delete; the foreign
      // key is the real guard, so translate its error instead of 500-ing.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new ApiError(
          400,
          'This event picked up activity while you were deleting it. Reload the page and archive it instead.'
        );
      }
      throw error;
    }

    // Deletion is not gated on status the way editing is, so the row that just
    // went may well have been a published one the listings are still serving
    // from cache. PATCH needs no such call: `isEventEditable` keeps it to
    // drafts and rejects, which never reach a listing.
    revalidateListings();

    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorHandler(error);
  }
}
