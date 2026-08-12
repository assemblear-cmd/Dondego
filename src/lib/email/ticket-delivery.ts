import type { Prisma } from '@prisma/client';
import QRCode from 'qrcode';
import { prisma } from '@/lib/prisma';
import { eventLocationLine } from '@/lib/event-display';
import { getAppUrl } from '@/lib/payments/stripe';
import { qrPayloadForToken } from '@/lib/tickets/tokens';
import { QR_CONTENT_ID, renderTicketEmail } from '@/lib/email/ticket-email';
import { emailConfigured, sendEmail } from '@/lib/email/transport';

// Delivery of issued tickets: one email per ticket, each carrying its own QR.
// Free and paid orders go through exactly the same path — the QR *is* the
// ticket either way; the paid scanner add-on gates scanning at the door, not
// issuing.
//
// Call this *after* the issuing transaction has committed: it does network I/O
// and must never hold a DB transaction open. It is idempotent (tickets already
// stamped `emailSentAt` are skipped) and never throws, so a mail outage cannot
// fail a checkout or make Stripe retry a webhook that already did its work.

// Q (25%) over M (15%): a ticket QR gets read off a phone screen at a dark
// door, and the payload is short enough that the redundancy is nearly free.
const QR_OPTIONS = { errorCorrectionLevel: 'Q', margin: 4, width: 512 } as const;

async function qrAttachmentFor(token: string) {
  try {
    const png = await QRCode.toBuffer(qrPayloadForToken(token), {
      type: 'png',
      ...QR_OPTIONS,
    });
    return {
      filename: 'ticket-qr.png',
      contentBase64: png.toString('base64'),
      contentType: 'image/png',
      contentId: QR_CONTENT_ID,
    };
  } catch (error) {
    // A missing attachment still leaves a usable ticket through its page.
    console.error('[email] QR render failed:', error);
    return null;
  }
}

/** A ticket is worth mailing while it can still get someone through a door. */
const LIVE_STATUSES = ['ISSUED', 'CHECKED_IN'] as const;

/** How far back the retry sweep looks. Past that, a ticket that never sent is
 *  a support case, not something to keep re-attempting forever. */
export const PENDING_TICKET_EMAIL_MAX_AGE_DAYS = 14;

/** Default batch per sweep — also the daily ceiling of Resend's free tier. */
export const PENDING_TICKET_EMAIL_BATCH = 100;

/**
 * Which tickets the retry sweep picks up: never delivered, still live, for an
 * event that has not ended yet, and issued recently enough to be worth
 * chasing. Pure, so the rule is unit-testable without a database.
 */
export function pendingTicketEmailWhere(
  now: Date,
  maxAgeDays: number = PENDING_TICKET_EMAIL_MAX_AGE_DAYS
): Prisma.TicketWhereInput {
  return {
    emailSentAt: null,
    status: { in: [...LIVE_STATUSES] },
    // A ticket for an event that is already over helps nobody.
    event: { endsAt: { gte: now } },
    createdAt: { gte: new Date(now.getTime() - maxAgeDays * 24 * 60 * 60 * 1000) },
  };
}

/**
 * Emails every not-yet-delivered live ticket of an order. Returns how many
 * emails the provider accepted.
 */
export async function sendTicketEmailsForOrder(orderId: string): Promise<number> {
  if (!emailConfigured()) {
    console.warn(`[email] Mail not configured — no ticket emails sent for order ${orderId}.`);
    return 0;
  }
  return deliverTickets({ orderId, emailSentAt: null, status: { in: [...LIVE_STATUSES] } });
}

/**
 * Explicit organizer delivery for a generated guest-list ticket. Unlike the
 * automatic order sweep this intentionally permits resending: "Email copy"
 * is a user action and may target a corrected address. The address is stored
 * on the ticket only after the provider accepts the message.
 */
export async function sendTicketEmailTo(ticketId: string, recipient: string): Promise<boolean> {
  if (!emailConfigured()) {
    console.warn(`[email] Mail not configured — generated ticket ${ticketId} was not sent.`);
    return false;
  }

  try {
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        event: {
          select: { title: true, startsAt: true, venue: true, address: true, city: true },
        },
        ticketType: { select: { name: true } },
        order: { select: { buyerName: true } },
      },
    });
    if (!ticket || !LIVE_STATUSES.includes(ticket.status as (typeof LIVE_STATUSES)[number])) {
      return false;
    }

    const attachment = await qrAttachmentFor(ticket.token);
    const message = renderTicketEmail({
      eventTitle: ticket.event.title,
      startsAt: ticket.event.startsAt,
      location: eventLocationLine(ticket.event),
      ticketTypeName: ticket.ticketType.name,
      attendeeName: ticket.attendeeName ?? ticket.order.buyerName,
      ticketUrl: `${getAppUrl()}/account/tickets/${ticket.id}`,
      hasQrImage: attachment !== null,
    });
    const delivered = await sendEmail({
      to: recipient,
      subject: message.subject,
      html: message.html,
      text: message.text,
      attachments: attachment ? [attachment] : undefined,
    });

    if (delivered) {
      await prisma.ticket.update({
        where: { id: ticket.id },
        data: { attendeeEmail: recipient, emailSentAt: new Date() },
      });
    }
    return delivered;
  } catch (error) {
    console.error('[email] Generated ticket delivery failed:', error);
    return false;
  }
}

/**
 * Retry sweep behind the cron target: picks up tickets whose email never left
 * — mail was unconfigured at issue time, or the provider was down — and sends
 * them. Idempotent against everything already stamped `emailSentAt`.
 */
export async function sendPendingTicketEmails(
  options: { now?: Date; limit?: number; maxAgeDays?: number } = {}
): Promise<{ matched: number; sent: number; skipped: boolean }> {
  const limit = options.limit ?? PENDING_TICKET_EMAIL_BATCH;
  const where = pendingTicketEmailWhere(options.now ?? new Date(), options.maxAgeDays);

  if (!emailConfigured()) {
    // Reported rather than silently zero: "nothing was pending" and "mail is
    // switched off" are different states, and only one of them needs a human.
    const matched = await prisma.ticket.count({ where }).catch(() => 0);
    console.warn(`[email] Mail not configured — ${matched} ticket(s) awaiting delivery.`);
    return { matched, sent: 0, skipped: true };
  }

  const matched = await prisma.ticket.count({ where });
  const sent = await deliverTickets(where, limit);
  if (matched > limit) {
    // A bounded batch must never read as "everything is delivered".
    console.warn(
      `[email] Retry sweep capped at ${limit}; ${matched - limit} left for the next run.`
    );
  }
  return { matched, sent, skipped: false };
}

async function deliverTickets(where: Prisma.TicketWhereInput, take?: number): Promise<number> {
  try {
    const tickets = await prisma.ticket.findMany({
      where,
      take,
      // Oldest first, so a capped batch drains the backlog instead of
      // re-reading the same head every run.
      orderBy: { createdAt: 'asc' },
      include: {
        event: {
          select: { title: true, startsAt: true, venue: true, address: true, city: true },
        },
        ticketType: { select: { name: true } },
        order: { select: { buyerName: true, buyerEmail: true } },
      },
    });

    const appUrl = getAppUrl();
    let sent = 0;

    for (const ticket of tickets) {
      const recipient = ticket.attendeeEmail?.trim() || ticket.order.buyerEmail.trim();
      if (!recipient) continue;

      const attachment = await qrAttachmentFor(ticket.token);
      const message = renderTicketEmail({
        eventTitle: ticket.event.title,
        startsAt: ticket.event.startsAt,
        location: eventLocationLine(ticket.event),
        ticketTypeName: ticket.ticketType.name,
        attendeeName: ticket.attendeeName ?? ticket.order.buyerName,
        ticketUrl: `${appUrl}/account/tickets/${ticket.id}`,
        hasQrImage: attachment !== null,
      });

      const delivered = await sendEmail({
        to: recipient,
        subject: message.subject,
        html: message.html,
        text: message.text,
        attachments: attachment ? [attachment] : undefined,
      });

      if (delivered) {
        // Stamped per ticket, so a partial failure only retries what is left.
        await prisma.ticket.update({
          where: { id: ticket.id },
          data: { emailSentAt: new Date() },
        });
        sent += 1;
      }
    }

    return sent;
  } catch (error) {
    console.error('[email] Ticket delivery failed:', error);
    return 0;
  }
}
