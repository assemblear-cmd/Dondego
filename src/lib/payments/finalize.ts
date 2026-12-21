import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { postRefundLedger, postTicketSaleLedger } from '@/lib/finance/ledger';
import { generateTicketToken } from '@/lib/tickets/tokens';
import { sendTicketEmailsForOrder } from '@/lib/email/ticket-delivery';

// Webhook-driven finalization. Everything here is idempotent: the webhook
// route dedupes Stripe event ids first, payments already PAID short-circuit,
// order-status transitions use guarded updateMany, ticket issuance checks for
// existing tickets, and ledger postings dedupe on idempotency keys.

type OrderWithItems = Prisma.OrderGetPayload<{
  include: { items: true; event: { select: { id: true; organizerId: true } } };
}>;

/**
 * Creates one Ticket row per purchased seat. No-op if tickets already exist.
 *
 * `attendeeNamesByType` names individual seats — free events issue one ticket
 * per attendee, so the buyer supplies who each seat is for. Seats without a
 * name (every paid order, and the webhook path that has none to hand) fall
 * back to the buyer.
 */
export async function issueTicketsForOrder(
  tx: Prisma.TransactionClient,
  order: OrderWithItems,
  attendeeNamesByType?: Map<string, string[]>
): Promise<number> {
  const existing = await tx.ticket.count({ where: { orderId: order.id } });
  if (existing > 0) return 0;

  const tickets = order.items.flatMap((item) => {
    const names = attendeeNamesByType?.get(item.ticketTypeId) ?? [];
    return Array.from({ length: item.quantity }, (_unused, seat) => ({
      token: generateTicketToken(),
      orderId: order.id,
      orderItemId: item.id,
      eventId: order.eventId,
      ticketTypeId: item.ticketTypeId,
      ownerUserId: order.userId,
      attendeeName: names[seat] ?? order.buyerName,
      attendeeEmail: order.buyerEmail,
    }));
  });
  if (tickets.length > 0) {
    await tx.ticket.createMany({ data: tickets });
  }
  return tickets.length;
}

async function releaseOrderInventory(tx: Prisma.TransactionClient, order: OrderWithItems) {
  for (const item of order.items) {
    await tx.ticketType.update({
      where: { id: item.ticketTypeId },
      data: { sold: { decrement: item.quantity } },
    });
  }
}

const PAYMENT_WITH_ORDERS = {
  order: { include: { items: true, event: { select: { id: true, organizerId: true } } } },
  promotionOrder: {
    include: { items: { include: { placement: true, promoService: true } } },
  },
} satisfies Prisma.PaymentInclude;

type PaymentWithOrders = Prisma.PaymentGetPayload<{ include: typeof PAYMENT_WITH_ORDERS }>;

async function loadPaymentBySession(sessionId: string) {
  return prisma.payment.findUnique({
    where: { providerSessionId: sessionId },
    include: PAYMENT_WITH_ORDERS,
  });
}

/** checkout.session.completed → confirm payment, issue tickets, post ledger. */
export async function handleSessionCompleted(sessionId: string, paymentIntentId: string | null) {
  const payment = await loadPaymentBySession(sessionId);
  if (!payment || payment.status === 'PAID') return;

  // Mailed after the transaction commits — email is network I/O and has no
  // business holding a DB transaction open.
  const ticketOrderId =
    payment.kind === 'TICKET_ORDER' && payment.order ? payment.order.id : null;

  await prisma.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: 'PAID', providerPaymentIntentId: paymentIntentId },
    });

    if (payment.kind === 'TICKET_ORDER' && payment.order) {
      const order = payment.order;
      await tx.order.updateMany({
        where: { id: order.id, status: 'PENDING' },
        data: { status: 'PAID' },
      });
      await issueTicketsForOrder(tx, order);
      if (order.currency === 'CLP') {
        await postTicketSaleLedger(tx, {
          orderId: order.id,
          organizerId: order.event.organizerId,
          eventId: order.eventId,
          grossClp: order.totalCents,
        });
      }
    }

    if (payment.kind === 'PROMOTION_ORDER' && payment.promotionOrder) {
      const promo = payment.promotionOrder;
      // Paid promotion goes to admin moderation.
      await tx.promotionOrder.update({
        where: { id: promo.id },
        data: { status: 'PENDING_REVIEW' },
      });
      await tx.promotionOrderItem.updateMany({
        where: { orderId: promo.id, status: 'PENDING_PAYMENT' },
        data: { status: 'PENDING_REVIEW' },
      });
      for (const item of promo.items) {
        if (item.placement) {
          await tx.homepageTilePlacement.updateMany({
            where: { id: item.placement.id, status: 'PENDING_PAYMENT' },
            data: { status: 'PENDING_REVIEW' },
          });
        }
      }
    }
  });

  if (ticketOrderId) {
    // Idempotent per ticket, so a webhook redelivery mails nothing twice.
    await sendTicketEmailsForOrder(ticketOrderId);
  }
}

/** checkout.session.expired / async_payment_failed → cancel the pending order
 *  and free inventory/slots. */
export async function handleSessionExpired(
  sessionId: string,
  paymentStatus: 'CANCELLED' | 'FAILED' = 'CANCELLED'
) {
  const payment = await loadPaymentBySession(sessionId);
  if (!payment || payment.status !== 'PENDING') return;
  await cancelPendingPayment(payment, paymentStatus);
}

/**
 * Cancels a payment that never completed, with its order, and frees the seats
 * or tile slots the order was holding. Returns whether this call cancelled it.
 *
 * The payment only moves if it is still PENDING when the transaction reaches
 * it, so a completion that lands at the same moment wins and nothing is freed
 * twice.
 */
export async function cancelPendingPayment(
  payment: PaymentWithOrders,
  paymentStatus: 'CANCELLED' | 'FAILED' = 'CANCELLED'
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const moved = await tx.payment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: { status: paymentStatus },
    });
    if (moved.count === 0) return false;

    if (payment.kind === 'TICKET_ORDER' && payment.order) {
      const cancelled = await tx.order.updateMany({
        where: { id: payment.order.id, status: 'PENDING' },
        data: { status: 'CANCELLED' },
      });
      if (cancelled.count > 0) {
        await releaseOrderInventory(tx, payment.order);
      }
    }

    if (payment.kind === 'PROMOTION_ORDER' && payment.promotionOrder) {
      const promo = payment.promotionOrder;
      await tx.promotionOrder.updateMany({
        where: { id: promo.id, status: 'PENDING_PAYMENT' },
        data: { status: 'CANCELLED' },
      });
      await tx.promotionOrderItem.updateMany({
        where: { orderId: promo.id, status: 'PENDING_PAYMENT' },
        data: { status: 'CANCELLED' },
      });
      await tx.homepageTilePlacement.updateMany({
        where: {
          id: { in: promo.items.map((item) => item.placementId).filter((id): id is string => !!id) },
          status: 'PENDING_PAYMENT',
        },
        data: { status: 'EXPIRED' },
      });
    }
    return true;
  });
}

/** Loads a payment with the orders cancelPendingPayment needs. */
export async function loadPaymentForCancel(paymentId: string) {
  return prisma.payment.findUnique({ where: { id: paymentId }, include: PAYMENT_WITH_ORDERS });
}

export type RefundResolution = {
  /** The buyer got everything back, so the order and its seats are void. */
  isFull: boolean;
  /** Cumulative refunded amount, clamped to what was actually charged. */
  refundedMinor: number;
};

/**
 * What a `charge.refunded` event means for the order behind it.
 *
 * Stripe sends the same event type for a partial refund as for a full one, and
 * `amount_refunded` — the cumulative total returned on the charge — is the only
 * thing separating "this order is void" from "the buyer got some money back".
 */
export function resolveRefund(amountRefundedMinor: number, chargedMinor: number): RefundResolution {
  const charged = Math.max(chargedMinor, 0);
  const refundedMinor = Math.min(Math.max(Math.trunc(amountRefundedMinor), 0), charged);
  return { refundedMinor, isFull: charged > 0 && refundedMinor >= charged };
}

/**
 * charge.refunded → reverse exactly what came back.
 *
 * Only a full refund voids the order: on a partial one the tickets stay valid
 * and the seats stay sold, because a charge-level event says nothing about
 * *which* seats were given back — cancelling all of them would take entry away
 * from a buyer who still holds most of what they paid for. Whoever issued the
 * partial refund cancels the specific tickets. The organizer's net is debited
 * for the refunded portion either way, and postRefundLedger posts only the
 * difference against what it already debited, so a second partial refund
 * accumulates and a webhook redelivery posts nothing.
 */
export async function handleChargeRefunded(paymentIntentId: string, amountRefundedMinor: number) {
  const payment = await prisma.payment.findFirst({
    where: { providerPaymentIntentId: paymentIntentId },
    include: {
      order: { include: { items: true, event: { select: { id: true, organizerId: true } } } },
    },
  });
  if (!payment || payment.status === 'REFUNDED') return;

  const refund = resolveRefund(amountRefundedMinor, payment.amountCents);
  if (refund.refundedMinor <= 0) return;

  await prisma.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: refund.isFull ? 'REFUNDED' : 'PARTIALLY_REFUNDED' },
    });

    if (payment.kind === 'TICKET_ORDER' && payment.order) {
      const order = payment.order;

      if (refund.isFull) {
        const changed = await tx.order.updateMany({
          where: { id: order.id, status: { in: ['PAID', 'paid'] } },
          data: { status: 'REFUNDED' },
        });
        if (changed.count > 0) {
          await tx.ticket.updateMany({
            where: { orderId: order.id, status: { in: ['ISSUED', 'CHECKED_IN'] } },
            data: { status: 'REFUNDED' },
          });
          await releaseOrderInventory(tx, order);
        }
      }

      // Outside the status guard above: the ledger dedupes on the amount
      // already debited, so a redelivery is a no-op there and a partial refund
      // still has to be posted even though the order stays PAID.
      if (order.currency === 'CLP') {
        await postRefundLedger(tx, {
          orderId: order.id,
          organizerId: order.event.organizerId,
          eventId: order.eventId,
          refundedGrossClp: Math.min(refund.refundedMinor, order.totalCents),
        });
      }
    }
  });
}
