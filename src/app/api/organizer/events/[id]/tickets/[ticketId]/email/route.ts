import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireEventOwnership, requireOrganizer } from '@/lib/authz';
import { organizerTicketEmailSchema } from '@/lib/organizer/validation';
import { sendTicketEmailTo } from '@/lib/email/ticket-delivery';
import { consumeRateLimit, emailKey, tooManyRequests } from '@/lib/rate-limit';

export async function POST(
  req: NextRequest,
  props: { params: Promise<{ id: string; ticketId: string }> }
) {
  const params = await props.params;
  try {
    const user = await requireOrganizer();
    const limit = await consumeRateLimit('organizer_ticket_user', user.id);
    if (!limit.ok) return tooManyRequests(limit);
    await requireEventOwnership(params.id, user);

    const ticket = await prisma.ticket.findFirst({
      where: { id: params.ticketId, eventId: params.id },
      select: { id: true },
    });
    if (!ticket) throw new ApiError(404, 'Ticket not found.');

    const parsed = organizerTicketEmailSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Validation error.');
    }

    // The address is the organizer's to choose, so the inbox gets its own budget.
    const recipientLimit = await consumeRateLimit('ticket_email_recipient', emailKey(parsed.data.email));
    if (!recipientLimit.ok) return tooManyRequests(recipientLimit);

    const sent = await sendTicketEmailTo(ticket.id, parsed.data.email);
    if (!sent) throw new ApiError(503, 'Email is unavailable. Save the ticket and try again later.');
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorHandler(error);
  }
}
