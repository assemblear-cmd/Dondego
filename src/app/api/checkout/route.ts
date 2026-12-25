import { NextRequest, NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { ApiError, errorHandler } from '@/lib/api-error';
import { ticketCheckoutSchema } from '@/lib/organizer/validation';
import { issueTicketsForOrder } from '@/lib/payments/finalize';
import { sendTicketEmailsForOrder } from '@/lib/email/ticket-delivery';
import { createStripeCheckoutSession, getAppUrl } from '@/lib/payments/stripe';
import { orderResultToken } from '@/lib/payments/order-access';
import { clientIp, consumeRateLimit, emailKey, tooManyRequests } from '@/lib/rate-limit';
import { checkFreeAllowance, perOrderLimitFor, type FreeTicketHolder } from '@/lib/tickets/free-allowance';

// New checkout for organizer-module events. Free orders (total 0) are issued
// immediately without Stripe; paid orders create a PENDING order + Payment and
// redirect to Stripe Checkout. Prices always come from DB rows, and the order
// only becomes PAID when the webhook confirms it.
//
// Free orders carry one extra gate: they need an account with a confirmed
// email, and seats are rationed per attendee and per account
// (src/lib/tickets/free-allowance.ts), because nothing else stops a single
// visitor from emptying a free guest list. Free ticket types also have a
// per-order cap in every order, paid ones included.

type FreeOrderItem = { ticketTypeId: string; quantity: number; attendeeNames?: string[] };

/**
 * Applies the free-ticket allowance to an order and returns the attendee name
 * for every seat, keyed by ticket type. Throws an ApiError the buyer can act
 * on when the order breaks a limit.
 */
async function resolveFreeAttendees(
  tx: Prisma.TransactionClient,
  input: {
    eventId: string;
    buyerName: string;
    buyerEmail: string;
    userId: string | null;
    items: FreeOrderItem[];
  }
): Promise<Map<string, string[]>> {
  // Read from the database, not the session: a session issued before the
  // buyer clicked the confirmation link would otherwise keep them out.
  let holder: FreeTicketHolder = 'guest';
  if (input.userId) {
    const account = await tx.user.findUnique({
      where: { id: input.userId },
      select: { emailVerifiedAt: true },
    });
    holder = account?.emailVerifiedAt ? 'verified' : 'unverified';
  }

  // Two requests for the same buyer, sent together, would both read "holds
  // nothing" below and both be issued a seat. A lock named after the buyer
  // makes the second wait until the first has committed, so it counts the
  // ticket the first one issued. The lock ends with the transaction, and the
  // keys are taken in a fixed order so two orders can never wait on each other.
  const buyerKeys = [
    `free-seat:${input.eventId}:email:${input.buyerEmail.toLowerCase()}`,
    ...(input.userId ? [`free-seat:${input.eventId}:user:${input.userId}`] : []),
  ].sort();
  for (const key of buyerKeys) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
  }

  // What this buyer already holds for the event. A signed-in buyer is matched
  // by account as well as by email, so swapping in a fresh address does not
  // reset the count. Only live tickets occupy the allowance — a cancelled or
  // refunded one gives its seat back.
  const held = await tx.ticket.findMany({
    where: {
      eventId: input.eventId,
      status: { in: ['ISSUED', 'CHECKED_IN'] },
      OR: [
        { attendeeEmail: { equals: input.buyerEmail, mode: 'insensitive' } },
        ...(input.userId ? [{ ownerUserId: input.userId }] : []),
      ],
    },
    select: { attendeeName: true },
  });

  const allowance = checkFreeAllowance({
    holder,
    buyerName: input.buyerName,
    quantity: input.items.reduce((sum, item) => sum + item.quantity, 0),
    attendeeNames: input.items.flatMap((item) => item.attendeeNames ?? []),
    alreadyIssued: held.length,
    existingNames: held.map((ticket) => ticket.attendeeName ?? ''),
  });
  if (!allowance.ok) throw new ApiError(allowance.status, allowance.error);

  // Names arrive in seat order across the items as the client listed them;
  // hand each ticket type its own slice. Keying by ticket type is safe because
  // the caller's ticket-type lookup already rejects a repeated id.
  const byType = new Map<string, string[]>();
  let seat = 0;
  for (const item of input.items) {
    byType.set(item.ticketTypeId, allowance.names.slice(seat, seat + item.quantity));
    seat += item.quantity;
  }
  return byType;
}

export async function POST(req: NextRequest) {
  // Guests can check out, so the key is the IP. Each request creates DB rows
  // and (for paid orders) a Stripe session — keep the per-IP rate modest.
  const limit = await consumeRateLimit('checkout_ip', clientIp(req.headers));
  if (!limit.ok) return tooManyRequests(limit);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const parsed = ticketCheckoutSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Validation error.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
  const { eventId, buyerName, buyerEmail, items } = parsed.data;

  // Tickets are mailed to whatever buyer address the request names, so the
  // address gets its own budget however many IPs the orders come from.
  const emailLimit = await consumeRateLimit('checkout_email', emailKey(buyerEmail));
  if (!emailLimit.ok) return tooManyRequests(emailLimit);

  const activeItems = items.filter((item) => item.quantity > 0);
  if (activeItems.length === 0) {
    return NextResponse.json({ error: 'Select at least one ticket.' }, { status: 400 });
  }

  try {
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, title: true, status: true, isPublished: true, isFree: true, organizerId: true },
    });
    if (!event) throw new ApiError(404, 'Event not found.');
    if (event.status !== 'PUBLISHED' || !event.isPublished) {
      throw new ApiError(400, 'This event is not open for ticket sales.');
    }

    const ticketTypeIds = activeItems.map((item) => item.ticketTypeId);
    const now = new Date();
    const currentUser = await getCurrentUser();

    const order = await prisma.$transaction(async (tx) => {
      const ticketTypes = await tx.ticketType.findMany({
        where: { id: { in: ticketTypeIds }, eventId },
      });
      if (ticketTypes.length !== ticketTypeIds.length) {
        throw new ApiError(400, 'One or more ticket types are invalid.');
      }

      const currencies = new Set(ticketTypes.map((tt) => tt.currency));
      if (currencies.size > 1) {
        throw new ApiError(400, 'Mixed-currency orders are not supported.');
      }
      const currency = ticketTypes[0]?.currency ?? 'CLP';

      for (const item of activeItems) {
        const tt = ticketTypes.find((t) => t.id === item.ticketTypeId)!;
        if (tt.status !== 'ACTIVE') {
          throw new ApiError(400, `"${tt.name}" is not on sale.`);
        }
        if (tt.salesStartAt && now < tt.salesStartAt) {
          throw new ApiError(400, `"${tt.name}" sales have not started yet.`);
        }
        if (tt.salesEndAt && now > tt.salesEndAt) {
          throw new ApiError(400, `"${tt.name}" sales have ended.`);
        }
        // A free type is always capped, so a paid ticket cannot carry an
        // unlimited number of free seats along with it.
        const perOrder = perOrderLimitFor(tt);
        if (perOrder !== null && item.quantity > perOrder) {
          throw new ApiError(400, `"${tt.name}" is limited to ${perOrder} per order.`);
        }
        const remaining = tt.quantity - tt.sold;
        if (item.quantity > remaining) {
          throw new ApiError(400, `"${tt.name}" only has ${remaining} tickets left.`);
        }
      }

      const totalCents = activeItems.reduce((sum, item) => {
        const tt = ticketTypes.find((t) => t.id === item.ticketTypeId)!;
        return sum + tt.priceCents * item.quantity;
      }, 0);
      const isFreeOrder = totalCents === 0;

      // Free seats are rationed per person, so a free order names its
      // attendees; paid seats stay under the buyer's name as before.
      const attendeeNamesByType = isFreeOrder
        ? await resolveFreeAttendees(tx, {
            eventId,
            buyerName,
            buyerEmail,
            userId: currentUser?.id ?? null,
            items: activeItems,
          })
        : undefined;

      const created = await tx.order.create({
        data: {
          buyerName,
          buyerEmail,
          totalCents,
          currency,
          status: isFreeOrder ? 'PAID' : 'PENDING',
          eventId,
          userId: currentUser?.id ?? null,
          items: {
            create: activeItems.map((item) => ({
              ticketTypeId: item.ticketTypeId,
              quantity: item.quantity,
              unitPriceCents: ticketTypes.find((t) => t.id === item.ticketTypeId)!.priceCents,
            })),
          },
        },
        include: { items: true, event: { select: { id: true, organizerId: true } } },
      });

      // Reserve inventory for PENDING orders; released on expiry/failure.
      //
      // The `remaining` check above reads a snapshot, and Postgres runs this
      // transaction at READ COMMITTED, so two concurrent buyers can both see
      // the last seats and both pass it. Re-testing capacity inside the write
      // closes that race: a row with no room left simply does not match the
      // filter, and `count === 0` is the oversell that did not happen — the
      // same guarded-updateMany idiom the order and check-in transitions use.
      for (const item of activeItems) {
        const tt = ticketTypes.find((t) => t.id === item.ticketTypeId)!;
        const reserved = await tx.ticketType.updateMany({
          where: { id: item.ticketTypeId, sold: { lte: tt.quantity - item.quantity } },
          data: { sold: { increment: item.quantity } },
        });
        if (reserved.count === 0) {
          throw new ApiError(409, `"${tt.name}" just sold out. Please choose fewer tickets.`);
        }
      }

      if (isFreeOrder) {
        await issueTicketsForOrder(tx, created, attendeeNamesByType);
      }

      return created;
    });

    if (order.status === 'PAID') {
      // Free order — tickets already issued, no Stripe involved. The QR
      // tickets are mailed outside the transaction; delivery never throws, so
      // a mail outage costs the email, not the tickets (they stay readable
      // under /account/tickets with `emailSentAt` left null).
      await sendTicketEmailsForOrder(order.id);
      // A guest has no account for the result page to recognise them by, so
      // they carry the signed link instead of the bare order id.
      return NextResponse.json(
        { orderId: order.id, free: true, resultToken: orderResultToken(order.id) },
        { status: 201 }
      );
    }

    const payment = await prisma.payment.create({
      data: {
        kind: 'TICKET_ORDER',
        orderId: order.id,
        amountCents: order.totalCents,
        currency: order.currency,
      },
    });

    try {
      const appUrl = getAppUrl();
      // Stripe sends the buyer back here, and a guest checkout has no session
      // for the result page to recognise. The token is what proves this
      // redirect belongs to the person who started the payment.
      const resultToken = orderResultToken(order.id);
      const session = await createStripeCheckoutSession({
        paymentId: payment.id,
        customerEmail: buyerEmail,
        lineItems: order.items.map((item) => ({
          name: event.title,
          unitAmountMinor: item.unitPriceCents,
          currency: order.currency,
          quantity: item.quantity,
        })),
        successUrl: `${appUrl}/checkout/result?order=${order.id}&outcome=success&t=${resultToken}`,
        cancelUrl: `${appUrl}/checkout/result?order=${order.id}&outcome=cancelled&t=${resultToken}`,
        metadata: { kind: 'TICKET_ORDER', orderId: order.id, eventId },
      });
      await prisma.payment.update({
        where: { id: payment.id },
        data: { providerSessionId: session.id },
      });
      return NextResponse.json({ orderId: order.id, url: session.url }, { status: 201 });
    } catch (stripeError) {
      // Roll the reservation back so a failed session start never strands seats.
      await prisma.$transaction(async (tx) => {
        const cancelled = await tx.order.updateMany({
          where: { id: order.id, status: 'PENDING' },
          data: { status: 'CANCELLED' },
        });
        if (cancelled.count > 0) {
          for (const item of order.items) {
            await tx.ticketType.update({
              where: { id: item.ticketTypeId },
              data: { sold: { decrement: item.quantity } },
            });
          }
        }
        await tx.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
      });
      if (stripeError instanceof ApiError) throw stripeError;
      console.error('Stripe session creation failed:', stripeError);
      throw new ApiError(502, 'Could not start the payment. Please try again.');
    }
  } catch (error) {
    return errorHandler(error);
  }
}
