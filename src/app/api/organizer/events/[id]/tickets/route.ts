import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireEventOwnership, requireOrganizer } from '@/lib/authz';
import { organizerTicketGenerateSchema } from '@/lib/organizer/validation';
import { generateTicketToken, qrPayloadForToken } from '@/lib/tickets/tokens';
import { consumeRateLimit, tooManyRequests } from '@/lib/rate-limit';

// Complimentary guest-list tickets issued by the event owner. The synthetic
// zero-total order keeps generated tickets inside the existing order/ticket
// schema, scanner, attendee list, and inventory accounting without pretending
// a paid sale happened or posting a finance-ledger entry.
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await requireOrganizer();
    const limit = await consumeRateLimit('organizer_ticket_user', user.id);
    if (!limit.ok) return tooManyRequests(limit);

    const event = await requireEventOwnership(params.id, user);
    if (event.status !== 'PUBLISHED' || !event.isPublished) {
      throw new ApiError(400, 'Publish this event before generating guest tickets.');
    }

    const parsed = organizerTicketGenerateSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Validation error.');
    }
    const { ticketTypeId, guestNames } = parsed.data;

    const tickets = await prisma.$transaction(async (tx) => {
      const ticketType = await tx.ticketType.findFirst({
        where: { id: ticketTypeId, eventId: event.id },
      });
      if (!ticketType) throw new ApiError(400, 'Ticket type not found for this event.');
      if (!['ACTIVE', 'PAUSED'].includes(ticketType.status)) {
        throw new ApiError(400, `“${ticketType.name}” cannot issue tickets in its current status.`);
      }
      const remaining = ticketType.quantity - ticketType.sold;
      if (guestNames.length > remaining) {
        throw new ApiError(400, `“${ticketType.name}” only has ${remaining} tickets left.`);
      }

      const order = await tx.order.create({
        data: {
          buyerName: user.name,
          buyerEmail: user.email,
          totalCents: 0,
          currency: ticketType.currency,
          status: 'PAID',
          eventId: event.id,
          userId: user.id,
          items: {
            create: {
              ticketTypeId: ticketType.id,
              quantity: guestNames.length,
              // Complimentary issue: no charge even for a normally paid type.
              unitPriceCents: 0,
            },
          },
        },
        include: { items: true },
      });
      const item = order.items[0];
      if (!item) throw new ApiError(500, 'Could not create ticket batch.');

      await tx.ticketType.update({
        where: { id: ticketType.id },
        data: { sold: { increment: guestNames.length } },
      });

      const created = [];
      for (const guestName of guestNames) {
        created.push(
          await tx.ticket.create({
            data: {
              token: generateTicketToken(),
              orderId: order.id,
              orderItemId: item.id,
              eventId: event.id,
              ticketTypeId: ticketType.id,
              attendeeName: guestName,
              ownerUserId: null,
              attendeeEmail: null,
            },
          })
        );
      }
      return created.map((ticket) => ({
        id: ticket.id,
        attendeeName: ticket.attendeeName ?? '',
        ticketTypeName: ticketType.name,
        qrPayload: qrPayloadForToken(ticket.token),
      }));
    });

    return NextResponse.json({ tickets }, { status: 201 });
  } catch (error) {
    return errorHandler(error);
  }
}
