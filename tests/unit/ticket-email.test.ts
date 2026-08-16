import {
  PENDING_TICKET_EMAIL_MAX_AGE_DAYS,
  pendingTicketEmailWhere,
} from '@/lib/email/ticket-delivery';
import {
  escapeHtml,
  QR_CONTENT_ID,
  renderTicketEmail,
  safeImageUrl,
} from '@/lib/email/ticket-email';
import { formatDate, formatTime } from '@/lib/format';

// 20:00 in Santiago (UTC-4 in September) — the ticket must show the local
// time, not the stored UTC instant.
const STARTS_AT = new Date('2026-09-13T00:00:00.000Z');

const base = {
  eventTitle: 'Noche de jazz',
  startsAt: STARTS_AT,
  description: 'Cuarteto en vivo, entrada por Loreto.',
  coverImage: 'https://cdn.example.com/afiche.jpg',
  location: 'Bar Loreto, Loreto 435, Santiago',
  organizerName: 'Sala Loreto',
  recipientEmail: 'ana@example.com',
  ticketUrl: 'https://dondego.cl/account/tickets/ckt_demo1',
  hasQrImage: true,
};

describe('renderTicketEmail', () => {
  it('carries every block the ticket is made of', () => {
    const { subject, html, text } = renderTicketEmail(base);

    for (const body of [html, text]) {
      expect(body).toContain('Noche de jazz');
      expect(body).toContain('Cuarteto en vivo, entrada por Loreto.');
      expect(body).toContain(formatDate(STARTS_AT, 'es'));
      expect(body).toContain(formatTime(STARTS_AT, 'es'));
      expect(body).toContain('Bar Loreto, Loreto 435, Santiago');
      expect(body).toContain('Sala Loreto');
      expect(body).toContain('ana@example.com');
    }
    // The wordmark sits above everything else in both bodies. Measured from
    // <body>, since the <title> in the head also carries the event name.
    const body = html.slice(html.indexOf('<body'));
    expect(body.indexOf('GO</span>')).toBeLessThan(body.indexOf('Noche de jazz'));
    expect(text.startsWith('DondeGO')).toBe(true);
    expect(html).toContain('https://cdn.example.com/afiche.jpg');
    expect(subject).toContain('Noche de jazz');
  });

  it('speaks Spanish unless a locale says otherwise', () => {
    expect(renderTicketEmail(base).subject).toBe('Tu entrada para Noche de jazz');
    expect(renderTicketEmail({ ...base, locale: 'en' }).subject).toBe(
      'Your ticket for Noche de jazz'
    );
  });

  it('renders the date in Santiago time, not UTC', () => {
    // Stored as 00:00Z on the 13th; the doors open at 20:00 on the 12th.
    const { text } = renderTicketEmail(base);
    expect(text).toContain(formatDate(new Date('2026-09-12T23:00:00.000Z'), 'es'));
    expect(text).not.toContain(formatDate(new Date('2026-09-13T14:00:00.000Z'), 'es'));
  });

  it('embeds the QR as an inline attachment rather than a remote image', () => {
    const { html } = renderTicketEmail(base);
    expect(html).toContain(`src="cid:${QR_CONTENT_ID}"`);
    // The poster is the only thing fetched from the network; the token itself
    // never reaches an image proxy.
    expect(html.match(/<img[^>]+src="https?:/g)).toHaveLength(1);
  });

  it('falls back to the ticket page when the QR image could not be built', () => {
    const { html, text } = renderTicketEmail({ ...base, hasQrImage: false });
    expect(html).not.toContain('cid:');
    expect(html).toContain('Abre tu entrada para mostrar el código QR');
    expect(text).toContain('https://dondego.cl/account/tickets/ckt_demo1');
  });

  it('drops every block the event has no value for', () => {
    const { html, text } = renderTicketEmail({
      ...base,
      description: '   ',
      coverImage: null,
      location: '',
      organizerName: null,
      recipientEmail: null,
    });

    for (const body of [html, text]) {
      expect(body).not.toContain('UBICACIÓN');
      expect(body).not.toContain('ORGANIZADOR');
      expect(body).not.toContain('CORREO ELECTRÓNICO');
      // What the ticket always has, whatever else is missing.
      expect(body).toContain('FECHA');
      expect(body).toContain('HORA');
      expect(body).toContain('Noche de jazz');
    }
    expect(html).not.toContain('<img src="https');
    expect(html).not.toContain('Cuarteto');
  });

  it('renders no poster for a URL that is not an absolute http(s) one', () => {
    const { html } = renderTicketEmail({
      ...base,
      coverImage: 'javascript:alert(1)', // eslint-disable-line no-script-url
    });
    expect(html).not.toContain('javascript:');
  });

  it('clamps a long description to a blurb', () => {
    const { html } = renderTicketEmail({ ...base, description: 'Palabra '.repeat(60) });
    expect(html).toContain('…');
    expect(html).not.toContain('Palabra '.repeat(40));
  });

  it('escapes organizer- and buyer-supplied text in the HTML body', () => {
    const { html } = renderTicketEmail({
      ...base,
      eventTitle: '<script>alert(1)</script>',
      location: 'Calle "Ñuñoa" & Co',
      organizerName: "O'Brien",
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&quot;Ñuñoa&quot; &amp; Co');
    expect(html).toContain('O&#39;Brien');
  });
});

describe('safeImageUrl', () => {
  it('keeps absolute http(s) posters and rejects everything else', () => {
    expect(safeImageUrl('https://cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
    expect(safeImageUrl('http://cdn.example.com/a.jpg')).toBe('http://cdn.example.com/a.jpg');
    expect(safeImageUrl('/uploads/a.jpg')).toBeNull();
    expect(safeImageUrl('data:image/png;base64,AAAA')).toBeNull();
    expect(safeImageUrl('  ')).toBeNull();
    expect(safeImageUrl(null)).toBeNull();
  });
});

describe('pendingTicketEmailWhere', () => {
  const now = new Date('2026-08-08T12:00:00.000Z');

  it('picks up only undelivered live tickets for events that have not ended', () => {
    expect(pendingTicketEmailWhere(now)).toEqual({
      emailSentAt: null,
      status: { in: ['ISSUED', 'CHECKED_IN'] },
      event: { endsAt: { gte: now } },
      createdAt: { gte: new Date('2026-07-25T12:00:00.000Z') },
    });
  });

  it('stops chasing tickets older than the retry window', () => {
    expect(PENDING_TICKET_EMAIL_MAX_AGE_DAYS).toBe(14);
    expect(pendingTicketEmailWhere(now, 2).createdAt).toEqual({
      gte: new Date('2026-08-06T12:00:00.000Z'),
    });
  });
});

describe('escapeHtml', () => {
  it('escapes every character that can break out of a text node or an attribute', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;'
    );
  });
});
