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
    // A missing image still leaves a usable ticket: the manual code and the
    // link to the ticket page carry the same token.
    console.error('[email] QR render failed:', error);
    return null;
  }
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

  try {
    const tickets = await prisma.ticket.findMany({
      where: {
        orderId,
        emailSentAt: null,
        status: { in: ['ISSUED', 'CHECKED_IN'] },
      },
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
        manualCode: qrPayloadForToken(ticket.token),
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
    console.error(`[email] Ticket delivery failed for order ${orderId}:`, error);
    return 0;
  }
}
