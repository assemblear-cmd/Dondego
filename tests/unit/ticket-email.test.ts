import {
  PENDING_TICKET_EMAIL_MAX_AGE_DAYS,
  pendingTicketEmailWhere,
} from '@/lib/email/ticket-delivery';
import { escapeHtml, QR_CONTENT_ID, renderTicketEmail } from '@/lib/email/ticket-email';
import { formatDate, formatTime } from '@/lib/format';

// 20:00 in Santiago (UTC-4 in September) — the email must show the local time,
// not the stored UTC instant.
const STARTS_AT = new Date('2026-09-13T00:00:00.000Z');

const base = {
  eventTitle: 'Noche de jazz',
  startsAt: STARTS_AT,
  location: 'Bar Loreto, Loreto 435, Santiago',
  ticketTypeName: 'Free entry',
  attendeeName: 'Ana Rojas',
  manualCode: 'DGO1.tok_demo_ticket',
  ticketUrl: 'https://dondego.cl/account/tickets/ckt_demo1',
  hasQrImage: true,
};

describe('renderTicketEmail', () => {
  it('carries the four things a ticket has to say', () => {
    const { subject, html, text } = renderTicketEmail(base);

    for (const body of [html, text]) {
      // Event name, date, time, address.
      expect(body).toContain('Noche de jazz');
      expect(body).toContain(formatDate(STARTS_AT));
      expect(body).toContain(formatTime(STARTS_AT));
      expect(body).toContain('Bar Loreto, Loreto 435, Santiago');
    }
    expect(subject).toContain('Noche de jazz');
  });

  it('renders the date in Santiago time, not UTC', () => {
    // Stored as 00:00Z on the 13th; the doors open at 20:00 on the 12th.
    const { text } = renderTicketEmail(base);
    expect(text).toContain('Sep 12, 2026');
  });

  it('embeds the QR as an inline attachment rather than a remote image', () => {
    const { html } = renderTicketEmail(base);
    expect(html).toContain(`src="cid:${QR_CONTENT_ID}"`);
    // Nothing hosted to fetch, so the token never reaches an image proxy.
    expect(html).not.toMatch(/<img[^>]+src="https?:/);
  });

  it('falls back to the manual code when the QR image could not be built', () => {
    const { html, text } = renderTicketEmail({ ...base, hasQrImage: false });
    expect(html).not.toContain('cid:');
    expect(html).toContain('DGO1.tok_demo_ticket');
    expect(text).toContain('DGO1.tok_demo_ticket');
  });

  it('always links back to the ticket page', () => {
    const { html, text } = renderTicketEmail(base);
    expect(html).toContain('https://dondego.cl/account/tickets/ckt_demo1');
    expect(text).toContain('https://dondego.cl/account/tickets/ckt_demo1');
  });

  it('escapes organizer- and buyer-supplied text in the HTML body', () => {
    const { html } = renderTicketEmail({
      ...base,
      eventTitle: '<script>alert(1)</script>',
      location: 'Calle "Ñuñoa" & Co',
      attendeeName: "O'Brien",
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&quot;Ñuñoa&quot; &amp; Co');
    expect(html).toContain('O&#39;Brien');
  });

  it('drops the holder line when no name was given', () => {
    const { html, text } = renderTicketEmail({ ...base, attendeeName: '  ' });
    expect(html).toContain('Free entry');
    expect(html).not.toContain('Free entry —');
    expect(text).toContain('Ticket: Free entry\n');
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
