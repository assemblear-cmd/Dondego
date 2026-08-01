import type { Event, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ApiError } from '@/lib/api-error';
import { DEFAULT_FREE_TICKET_NAME, DEFAULT_FREE_TICKET_QUANTITY } from '@/lib/organizer/defaults';

// One publish path for both entry points: the "Publish" button on the create
// form and the one on an existing draft.

/**
 * Guarantees the event has something to admit people with. A free event that
 * never opened the Tickets block gets a single 0-priced ticket type, so
 * publishing with just a name still produces a working registration.
 * Paid events must declare their own tickets — we will not invent a price.
 */
export async function ensureSellableTickets(
  tx: Prisma.TransactionClient,
  event: Pick<Event, 'id' | 'isFree'>
): Promise<void> {
  const existing = await tx.ticketType.count({
    where: { eventId: event.id, status: { in: ['ACTIVE', 'DRAFT'] } },
  });
  if (existing > 0) return;

  if (!event.isFree) {
    throw new ApiError(400, 'Add at least one ticket type before submitting a paid event.');
  }

  await tx.ticketType.create({
    data: {
      eventId: event.id,
      name: DEFAULT_FREE_TICKET_NAME,
      priceCents: 0,
      currency: 'CLP',
      quantity: DEFAULT_FREE_TICKET_QUANTITY,
      status: 'ACTIVE',
    },
  });
}

/** DRAFT/REJECTED → IN_REVIEW, with the moderation log entry. */
export async function submitEventForReview(
  event: Pick<Event, 'id' | 'isFree' | 'status'>,
  actorId: string
): Promise<void> {
  if (!['DRAFT', 'REJECTED'].includes(event.status)) {
    throw new ApiError(400, `Events in status ${event.status} cannot be submitted.`);
  }

  await prisma.$transaction(async (tx) => {
    await ensureSellableTickets(tx, event);
    await tx.event.update({
      where: { id: event.id },
      data: { status: 'IN_REVIEW', isPublished: false, moderationNotes: null },
    });
    await tx.eventModerationLog.create({
      data: { eventId: event.id, actorId, action: 'IN_REVIEW' },
    });
  });
}
