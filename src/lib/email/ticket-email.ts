import { defaultLocale } from '@/i18n/config';
import { formatDate, formatTime } from '@/lib/format';

// The ticket itself: subject, HTML and plain-text bodies. Pure — it takes
// values and returns strings, so the whole layout is unit-testable without a
// database or a mail provider.
//
// The layout carries exactly what a DondeGO ticket has to say and nothing
// else: the wordmark, the poster, the event (title + blurb), the QR, the date,
// the time, the address, the organizer, and the address this copy was sent to.
// Everything but the date is optional at the data level — events published
// before a field existed, or organizers who never filled it in — and a block
// with no value is *dropped*, never rendered as an empty label or a
// "to be announced" placeholder.
//
// Every ticket is emailed individually, because every ticket is a distinct
// entry token. The QR travels as an inline attachment referenced by `cid:`
// rather than as a hosted image: nothing has to be fetched for the code to
// render, and the token never reaches a third-party image proxy. The poster is
// a plain remote `<img>` — it is the event's public cover art, so there is
// nothing in it worth the weight of attaching a second image to every send.

export const QR_CONTENT_ID = 'ticket-qr';

/** Long organizer copy is a blurb on the ticket, not the event page. */
const DESCRIPTION_LIMIT = 220;

export type TicketEmailInput = {
  eventTitle: string;
  startsAt: Date;
  /** Blurb under the title. Omit for events that have no description. */
  description?: string | null;
  /** Poster URL. Only absolute http(s) URLs are rendered. */
  coverImage?: string | null;
  /** Full location line, e.g. "Bar Loreto, Loreto 435, Santiago". */
  location?: string | null;
  /** Organization page name, or the organizer's own name. */
  organizerName?: string | null;
  /** Address this copy of the ticket was sent to. */
  recipientEmail?: string | null;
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
 * (event title, address, poster URL), so it is escaped on the way in.
 */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

const STRINGS = {
  es: {
    subject: 'Tu entrada para',
    event: 'EVENTO',
    date: 'FECHA',
    time: 'HORA',
    location: 'UBICACIÓN',
    organizer: 'ORGANIZADOR',
    email: 'CORREO ELECTRÓNICO',
    poster: 'Afiche del evento',
    qrAlt: 'Código QR de la entrada',
    qrHint: 'Muestra este código QR en la entrada.',
    qrAttached: 'Si la imagen no se carga, el QR va adjunto a este correo.',
    qrMissing: 'Abre tu entrada para mostrar el código QR en la entrada:',
  },
  en: {
    subject: 'Your ticket for',
    event: 'EVENT',
    date: 'DATE',
    time: 'TIME',
    location: 'LOCATION',
    organizer: 'ORGANIZER',
    email: 'EMAIL',
    poster: 'Event poster',
    qrAlt: 'Ticket QR code',
    qrHint: 'Show this QR code at the entrance.',
    qrAttached: 'If the image does not load, the QR is attached to this email.',
    qrMissing: 'Open your ticket to display its QR code at the entrance:',
  },
} as const;

function stringsFor(locale: string) {
  return locale === 'en' ? STRINGS.en : STRINGS.es;
}

/**
 * Organizers paste their poster URL by hand, so the value reaching an `src`
 * attribute is checked rather than trusted: anything that is not an absolute
 * http(s) URL simply loses the poster block.
 */
export function safeImageUrl(value: string | null | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Trims a blurb to one readable paragraph, cutting on a word boundary. */
function clamp(value: string, limit: number): string {
  if (value.length <= limit) return value;
  const cut = value.slice(0, limit);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > limit / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** Collapses whitespace and turns a blank value into "this block is absent". */
function clean(value: string | null | undefined): string | null {
  const trimmed = value?.replace(/\s+/g, ' ').trim();
  return trimmed ? trimmed : null;
}

type Detail = { label: string; value: string };

/**
 * The detail block, two labelled columns per row — and a single full-width
 * column on the last row when the event filled in an odd number of them.
 */
function detailBlock(details: Detail[]): string {
  const rows: string[] = [];
  for (let i = 0; i < details.length; i += 2) {
    const pair = details.slice(i, i + 2);
    const cells = pair
      .map(
        (detail) => `<td width="50%" valign="top" style="padding:0 12px 16px 0;">
                        <div style="font:700 11px/16px Helvetica,Arial,sans-serif;letter-spacing:0.08em;color:#9ca3af;">${escapeHtml(detail.label)}</div>
                        <div style="padding-top:2px;font:400 15px/22px Helvetica,Arial,sans-serif;color:#1E0A3C;">${escapeHtml(detail.value)}</div>
                      </td>`
      )
      .join('\n                      ');
    rows.push(`<tr>
                      ${cells}${pair.length === 1 ? '\n                      <td width="50%"></td>' : ''}
                    </tr>`);
  }

  return `<tr>
              <td style="padding:20px 24px 4px 24px;border-top:1px solid #e5e7eb;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                    ${rows.join('\n                    ')}
                </table>
              </td>
            </tr>`;
}

export function renderTicketEmail(input: TicketEmailInput): RenderedEmail {
  const locale = input.locale ?? defaultLocale;
  const t = stringsFor(locale);

  const title = input.eventTitle.trim();
  const description = clean(input.description);
  const blurb = description ? clamp(description, DESCRIPTION_LIMIT) : null;
  const poster = safeImageUrl(input.coverImage);
  const location = clean(input.location);
  const organizer = clean(input.organizerName);
  const recipient = clean(input.recipientEmail);

  const details: Detail[] = [
    { label: t.date, value: formatDate(input.startsAt, locale) },
    { label: t.time, value: formatTime(input.startsAt, locale) },
  ];
  if (location) details.push({ label: t.location, value: location });
  if (organizer) details.push({ label: t.organizer, value: organizer });
  if (recipient) details.push({ label: t.email, value: recipient });

  const subject = `${t.subject} ${title}`;

  const text = [
    'DondeGO',
    '',
    subject,
    ...(blurb ? ['', blurb] : []),
    '',
    ...details.map((detail) => `${detail.label}: ${detail.value}`),
    '',
    input.hasQrImage ? `${t.qrHint} ${t.qrAttached}` : `${t.qrMissing} ${input.ticketUrl}`,
  ].join('\n');

  const posterBlock = poster
    ? `<tr>
              <td style="padding:0;">
                <img src="${escapeHtml(poster)}" width="600" alt="${escapeHtml(t.poster)}"
                     style="display:block;width:100%;max-width:600px;height:auto;border:0;" />
              </td>
            </tr>`
    : '';

  const blurbBlock = blurb
    ? `<tr>
              <td style="padding:8px 24px 0 24px;font:400 15px/22px Helvetica,Arial,sans-serif;color:#4b5563;">
                ${escapeHtml(blurb)}
              </td>
            </tr>`
    : '';

  const qrBlock = input.hasQrImage
    ? `<tr>
              <td align="center" style="padding:24px 24px 0 24px;">
                <img src="cid:${QR_CONTENT_ID}" width="220" height="220" alt="${escapeHtml(t.qrAlt)}"
                     style="display:block;width:220px;height:220px;border:0;" />
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:12px 24px 20px 24px;font:400 13px/20px Helvetica,Arial,sans-serif;color:#6b7280;">
                ${escapeHtml(t.qrHint)}<br />${escapeHtml(t.qrAttached)}
              </td>
            </tr>`
    : `<tr>
              <td align="center" style="padding:24px 24px 20px 24px;font:400 13px/20px Helvetica,Arial,sans-serif;color:#6b7280;">
                ${escapeHtml(t.qrMissing)}<br />
                <a href="${escapeHtml(input.ticketUrl)}" style="color:#E21B2D;text-decoration:underline;">${escapeHtml(input.ticketUrl)}</a>
              </td>
            </tr>`;

  const html = `<!doctype html>
<html>
  <head>
    <!-- Without an explicit charset, clients fall back to latin-1 and accented
         venue names and the "…" of a clamped blurb arrive as mojibake. -->
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:24px 0;background:#f4f4f5;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
      <tr>
        <td align="center">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600"
                 style="width:600px;max-width:100%;background:#ffffff;border-radius:16px;overflow:hidden;">
            <tr>
              <td align="center" style="padding:20px 24px;border-bottom:1px solid #e5e7eb;font:800 24px/30px Helvetica,Arial,sans-serif;color:#1E0A3C;letter-spacing:-0.01em;">
                Donde<span style="color:#E21B2D;">GO</span>
              </td>
            </tr>
            ${posterBlock}
            <tr>
              <td style="padding:24px 24px 0 24px;font:700 11px/16px Helvetica,Arial,sans-serif;letter-spacing:0.08em;color:#9ca3af;">
                ${escapeHtml(t.event)}
              </td>
            </tr>
            <tr>
              <td style="padding:4px 24px 0 24px;font:700 22px/28px Helvetica,Arial,sans-serif;color:#1E0A3C;">
                ${escapeHtml(title)}
              </td>
            </tr>
            ${blurbBlock}
            ${qrBlock}
            ${detailBlock(details)}
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}
