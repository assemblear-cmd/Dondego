import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { errorHandler } from '@/lib/api-error';
import { requireEventOwnership, requireOrganizer } from '@/lib/authz';
import { mobileOrganizerAttendee } from '@/lib/mobile/organizer';

const PAGE_SIZE = 100;

/** Paginated registrations/check-ins for one event owned by the caller. */
export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await requireOrganizer();
    await requireEventOwnership(params.id, user);

    const query = new URL(req.url).searchParams;
    const scope = query.get('scope') === 'checked-in' ? 'checked-in' : 'registrations';
    const requestedPage = Number.parseInt(query.get('page') ?? '1', 10);
    const page = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const where: Prisma.TicketWhereInput = scope === 'checked-in'
      ? { eventId: params.id, status: 'CHECKED_IN' }
      : { eventId: params.id, status: { in: ['ISSUED', 'CHECKED_IN'] } };

    const [total, tickets] = await Promise.all([
      prisma.ticket.count({ where }),
      prisma.ticket.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          status: true,
          attendeeName: true,
          attendeeEmail: true,
          checkedInAt: true,
          order: { select: { buyerName: true, buyerEmail: true } },
        },
      }),
    ]);

    return NextResponse.json({
      scope,
      page,
      pageSize: PAGE_SIZE,
      total,
      attendees: tickets.map(mobileOrganizerAttendee),
    });
  } catch (error) {
    return errorHandler(error);
  }
}
