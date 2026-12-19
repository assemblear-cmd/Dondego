import { NextRequest, NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

// Only the tiers a buyer can see on the event page. Draft, paused and archived
// tiers are the organizer's working state.
const PUBLIC_TICKET_TYPES: Prisma.TicketTypeWhereInput = {
  status: { in: ['ACTIVE', 'SOLD_OUT'] },
};

// Public projection: never expose organizer contact details (contactName /
// contactEmail / contactPhone) or internal moderationNotes to unauthenticated
// callers. Mirrors the field whitelist used by the /api/v1 event routes.
const PUBLIC_EVENT_SELECT = {
  id: true,
  title: true,
  shortDescription: true,
  description: true,
  category: true,
  venue: true,
  city: true,
  address: true,
  startsAt: true,
  endsAt: true,
  coverImage: true,
  isFree: true,
  isPublished: true,
  status: true,
  createdAt: true,
  organizer: { select: { id: true, name: true } },
  ticketTypes: { where: PUBLIC_TICKET_TYPES },
} as const;

export async function GET(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const event = await prisma.event.findUnique({
    where: { id: params.id },
    select: PUBLIC_EVENT_SELECT,
  });

  if (!event || event.status !== 'PUBLISHED' || !event.isPublished) {
    return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
  }

  return NextResponse.json({ event });
}
