import { formatDate, formatTime } from '@/lib/format';

// The ticket email itself: subject, HTML and plain-text bodies. Pure — it takes
// values and returns strings, so the whole layout is unit-testable without a
// database or a mail provider.
//
// Every ticket is emailed individually, because every ticket is a distinct
// entry token. The QR travels as an inline attachment referenced by `cid:`
// rather than as a hosted image: nothing has to be fetched for the code to
// render, and the token never reaches a third-party image proxy.

export const QR_CONTENT_ID = 'ticket-qr';

export type TicketEmailInput = {
  eventTitle: string;
  startsAt: Date;
  /** Full location line, e.g. "Bar Loreto, Loreto 435, Santiago". */
  location: string;
  ticketTypeName: string;
  attendeeName: string | null;
  /** Human-readable fallback code, e.g. "DGO1.<token>". */
  manualCode: string;
  /** Absolute URL of the ticket page on the site. */
  ticketUrl: string;
  /** True when the QR is attached inline and can be referenced by `cid:`. */
  hasQrImage: boolean;
  locale?: string;
};

export type RenderedEmail = {
  subject: string;
  html: string;
  text: string;
};

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Everything interpolated into the HTML body is organizer- or buyer-supplied
 * (event title, address, attendee name), so it is escaped on the way in.
 */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

export function renderTicketEmail(input: TicketEmailInput): RenderedEmail {
  const locale = input.locale ?? 'en';
  const date = formatDate(input.startsAt, locale);
  const time = formatTime(input.startsAt, locale);
  const holder = input.attendeeName?.trim() || null;

  const subject = `Your ticket for ${input.eventTitle}`;

  const text = [
    `Your ticket for ${input.eventTitle}`,
    '',
    `Date: ${date}`,
    `Time: ${time}`,
    `Address: ${input.location}`,
    `Ticket: ${input.ticketTypeName}${holder ? ` — ${holder}` : ''}`,
    '',
    input.hasQrImage
      ? 'Your QR code is attached to this email. Show it at the entrance.'
      : 'Show the code below at the entrance.',
    `Code: ${input.manualCode}`,
    '',
    `Open your ticket: ${input.ticketUrl}`,
    '',
    'This ticket admits one person and can only be scanned once.',
  ].join('\n');

  const qrBlock = input.hasQrImage
    ? `<tr>
              <td align="center" style="padding:24px 24px 8px 24px;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border-radius:12px;">
                  <tr><td style="padding:16px;">
                    <img src="cid:${QR_CONTENT_ID}" width="240" height="240" alt="Ticket QR code"
                         style="display:block;width:240px;height:240px;" />
                  </td></tr>
                </table>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:0 24px 4px 24px;font:400 13px/20px Helvetica,Arial,sans-serif;color:#6b7280;">
                Show this code at the entrance. If the image does not load, the QR is attached to this email.
              </td>
            </tr>`
    : `<tr>
              <td align="center" style="padding:24px 24px 4px 24px;font:400 13px/20px Helvetica,Arial,sans-serif;color:#6b7280;">
                Show the code below at the entrance.
              </td>
            </tr>`;

  const html = `<!doctype html>
<html>
  <head>
    <!-- Without an explicit charset, clients fall back to latin-1 and the
         "·" separator and accented venue names arrive as mojibake. -->
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:24px 0;background:#f4f4f5;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
      <tr>
        <td align="center">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="480"
                 style="width:480px;max-width:100%;background:#ffffff;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:24px 24px 0 24px;font:700 22px/28px Helvetica,Arial,sans-serif;color:#111827;">
                ${escapeHtml(input.eventTitle)}
              </td>
            </tr>
            <tr>
              <td style="padding:8px 24px 0 24px;font:400 15px/22px Helvetica,Arial,sans-serif;color:#374151;">
                <strong>${escapeHtml(date)}</strong> · ${escapeHtml(time)}<br />
                ${escapeHtml(input.location)}
              </td>
            </tr>
            ${qrBlock}
            <tr>
              <td align="center" style="padding:8px 24px 0 24px;font:400 12px/18px Helvetica,Arial,sans-serif;color:#9ca3af;word-break:break-all;">
                ${escapeHtml(input.manualCode)}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px 0 24px;font:400 14px/20px Helvetica,Arial,sans-serif;color:#374151;border-top:1px solid #e5e7eb;">
                ${escapeHtml(input.ticketTypeName)}${holder ? ` — ${escapeHtml(holder)}` : ''}
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:20px 24px 24px 24px;">
                <a href="${escapeHtml(input.ticketUrl)}"
                   style="display:inline-block;padding:12px 20px;border-radius:999px;background:#ff5a5f;color:#ffffff;font:700 14px/20px Helvetica,Arial,sans-serif;text-decoration:none;">
                  Open my ticket
                </a>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:0 24px 24px 24px;font:400 12px/18px Helvetica,Arial,sans-serif;color:#9ca3af;">
                This ticket admits one person and can only be scanned once.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}
