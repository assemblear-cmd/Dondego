import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { errorHandler } from '@/lib/api-error';
import { requireOrganizer } from '@/lib/authz';
import { mobileOrganizerEvent } from '@/lib/mobile/organizer';

// Every event the caller organizes, newest first — the list behind the app's
// "Your events" screen. Creation stays on POST /api/organizer/events.

export async function GET() {
  try {
    const user = await requireOrganizer();

    const events = await prisma.event.findMany({
      where: { organizerId: user.id },
      select: {
        id: true,
        title: true,
        status: true,
        startsAt: true,
        endsAt: true,
        isFree: true,
        coverImage: true,
        ticketTypes: { select: { sold: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({
      events: events.map((event) => ({
        ...mobileOrganizerEvent(event),
        ticketTypeCount: event.ticketTypes.length,
        soldTickets: event.ticketTypes.reduce((sum, type) => sum + type.sold, 0),
      })),
    });
  } catch (error) {
    return errorHandler(error);
  }
}
