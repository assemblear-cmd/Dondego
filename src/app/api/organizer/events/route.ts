import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireOrganizer } from '@/lib/authz';
import { defaultEventSchedule } from '@/lib/organizer/defaults';
import { submitEventForReview } from '@/lib/organizer/publish';
import { organizerEventCreateSchema } from '@/lib/organizer/validation';

// Organizer event drafts. Creation always starts in DRAFT with isPublished
// false; publication only ever happens through admin moderation. The name is
// the only required field — everything else falls back to a default so an
// organizer can go from "Create event" to "Publish" in one screen.

export async function POST(req: NextRequest) {
  try {
    const user = await requireOrganizer();

    const parsed = organizerEventCreateSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Validation error.');
    }
    const data = parsed.data;

    const fallback = defaultEventSchedule();
    const startsAt = data.startsAt ? new Date(data.startsAt) : fallback.startsAt;
    const endsAt = data.endsAt ? new Date(data.endsAt) : new Date(startsAt.getTime() + (fallback.endsAt.getTime() - fallback.startsAt.getTime()));
    if (isNaN(startsAt.getTime()) || isNaN(endsAt.getTime())) {
      throw new ApiError(400, 'Invalid start or end date.');
    }
    if (endsAt <= startsAt) {
      throw new ApiError(400, 'End date must be after start date.');
    }

    const isFree = data.eventType === 'free';
    const ticketPrice = data.ticket?.price ?? 0;
    if (isFree && ticketPrice > 0) {
      throw new ApiError(400, 'Free events can only have tickets priced 0.');
    }
    // Checked before anything is written: a paid event that cannot be
    // published would otherwise leave a draft behind on every retry.
    if (data.publish && !isFree && !data.ticket) {
      throw new ApiError(400, 'Add at least one ticket type before submitting a paid event.');
    }

    // An organizer who runs an organization page publishes under it: the event
    // then carries that page's name and blue check instead of a personal
    // account. Read from the owner link, never from the request body.
    const organization = await prisma.organization.findUnique({
      where: { ownerId: user.id },
      select: { id: true },
    });

    const event = await prisma.event.create({
      data: {
        title: data.title,
        shortDescription: data.shortDescription || null,
        description: data.description ?? '',
        category: data.category,
        venue: data.venue?.trim() || data.address?.trim() || '',
        address: data.address ?? '',
        city: data.city?.trim() || 'Santiago',
        startsAt,
        endsAt,
        // No poster means the black title poster, not a stock photo standing
        // in for artwork the organizer never chose.
        coverImage: data.coverImage ?? '',
        isFree,
        rules: data.rules || null,
        contactName: data.contactName || null,
        contactEmail: data.contactEmail || null,
        contactPhone: data.contactPhone || null,
        status: 'DRAFT',
        isPublished: false,
        organizerId: user.id,
        organizationId: organization?.id ?? null,
      },
    });

    if (data.ticket && (data.ticket.name || data.ticket.price != null || data.ticket.quantity != null)) {
      await prisma.ticketType.create({
        data: {
          eventId: event.id,
          name: data.ticket.name || (isFree ? 'Free entry' : 'General admission'),
          priceCents: ticketPrice,
          currency: (data.ticket.currency || 'CLP').toUpperCase(),
          quantity: data.ticket.quantity ?? 100,
          status: 'ACTIVE',
        },
      });
    }

    // One request covers "Publish" on the create form: the draft is written and
    // handed to moderation together, so a failure never leaves a half-published
    // event behind.
    if (data.publish) {
      await submitEventForReview(event, user.id);
    }

    return NextResponse.json(
      { event: { id: event.id, status: data.publish ? 'IN_REVIEW' : event.status } },
      { status: 201 }
    );
  } catch (error) {
    return errorHandler(error);
  }
}

export async function GET() {
  try {
    const user = await requireOrganizer();
    const events = await prisma.event.findMany({
      where: { organizerId: user.id },
      select: { id: true, title: true, status: true, startsAt: true, isFree: true },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json({ events });
  } catch (error) {
    return errorHandler(error);
  }
}
