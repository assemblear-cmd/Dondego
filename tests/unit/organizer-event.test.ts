import {
  eventLocationLine,
  eventLocationParts,
  eventMapsUrl,
  LOCATION_TBA,
} from '@/lib/event-display';
import { ticketQrPayload } from '@/lib/tickets/tokens';
import { defaultEventSchedule, defaultScheduleFormValues } from '@/lib/organizer/defaults';
import {
  organizerEventCreateSchema,
  organizerTicketEmailSchema,
  organizerTicketGenerateSchema,
} from '@/lib/organizer/validation';

describe('organizerEventCreateSchema', () => {
  it('accepts an event that has nothing but a name', () => {
    const parsed = organizerEventCreateSchema.safeParse({ title: 'Noche de jazz' });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.title).toBe('Noche de jazz');
    // Name-only publishes are free by default and stay drafts unless asked.
    expect(parsed.data.eventType).toBe('free');
    expect(parsed.data.category).toBe('otros');
    expect(parsed.data.publish).toBe(false);
  });

  it('rejects an event with no name', () => {
    expect(organizerEventCreateSchema.safeParse({ title: '   ' }).success).toBe(false);
    expect(organizerEventCreateSchema.safeParse({}).success).toBe(false);
  });

  it('keeps the optional blocks optional', () => {
    const parsed = organizerEventCreateSchema.safeParse({
      title: 'Feria del libro',
      description: '',
      address: '',
      startsAt: '',
      endsAt: '',
      coverImage: '',
      rules: '',
      contactEmail: '',
    });
    expect(parsed.success).toBe(true);
  });

  it('still validates the optional blocks when they are filled in', () => {
    expect(
      organizerEventCreateSchema.safeParse({ title: 'Show', contactEmail: 'not-an-email' }).success
    ).toBe(false);
    expect(
      organizerEventCreateSchema.safeParse({ title: 'Show', coverImage: 'javascript:alert(1)' }).success
    ).toBe(false);
  });

  it('carries the publish flag and an inline ticket type', () => {
    const parsed = organizerEventCreateSchema.safeParse({
      title: 'Concierto',
      eventType: 'paid',
      publish: true,
      ticket: { name: 'General', price: 12000, quantity: 200 },
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.publish).toBe(true);
    expect(parsed.data.ticket).toEqual({ name: 'General', price: 12000, quantity: 200 });
  });
});

describe('organizer guest ticket validation', () => {
  it('accepts one name per complimentary ticket', () => {
    const parsed = organizerTicketGenerateSchema.safeParse({
      ticketTypeId: 'tt_general',
      guestNames: [' Ana Rojas ', 'Luis Soto'],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.guestNames).toEqual(['Ana Rojas', 'Luis Soto']);
  });

  it('rejects empty guest lists and oversized batches', () => {
    expect(
      organizerTicketGenerateSchema.safeParse({ ticketTypeId: 'tt_general', guestNames: [] }).success
    ).toBe(false);
    expect(
      organizerTicketGenerateSchema.safeParse({
        ticketTypeId: 'tt_general',
        guestNames: Array.from({ length: 21 }, (_, index) => `Guest ${index}`),
      }).success
    ).toBe(false);
  });

  it('requires a real destination for an email copy', () => {
    expect(organizerTicketEmailSchema.safeParse({ email: 'guest@example.com' }).success).toBe(true);
    expect(organizerTicketEmailSchema.safeParse({ email: 'not-an-email' }).success).toBe(false);
  });
});

describe('defaultEventSchedule', () => {
  it('lands on tomorrow at 20:00 Santiago time', () => {
    // Wed 2026-07-01 15:00 UTC = 11:00 in Santiago (-04:00) → Thu 2026-07-02.
    const { startsAt, endsAt } = defaultEventSchedule(new Date('2026-07-01T15:00:00Z'));
    expect(startsAt.toISOString()).toBe('2026-07-03T00:00:00.000Z'); // 20:00 -04:00
    expect(endsAt.getTime() - startsAt.getTime()).toBe(3 * 60 * 60 * 1000);
  });

  it('is always in the future, so a name-only event is never born expired', () => {
    const now = new Date('2026-07-01T23:30:00Z');
    expect(defaultEventSchedule(now).startsAt.getTime()).toBeGreaterThan(now.getTime());
  });

  it('exposes the same defaults in the form-value shape', () => {
    const values = defaultScheduleFormValues(new Date('2026-07-01T15:00:00Z'));
    expect(values.startsAt).toBe('2026-07-03T00:00');
    expect(values.endsAt).toBe('2026-07-03T03:00');
  });
});

describe('eventLocationLine', () => {
  it('joins whichever parts the organizer filled in', () => {
    expect(eventLocationLine({ venue: 'Teatro Municipal', address: 'Agustinas 794', city: 'Santiago' })).toBe(
      'Teatro Municipal, Agustinas 794, Santiago'
    );
    expect(eventLocationLine({ venue: '', address: '', city: 'Santiago' })).toBe('Santiago');
  });

  it('does not repeat a venue that is also the address', () => {
    expect(eventLocationLine({ venue: 'Bar Loreto', address: 'Bar Loreto', city: 'Santiago' })).toBe(
      'Bar Loreto, Santiago'
    );
    expect(eventLocationLine({ venue: 'Santiago', address: 'santiago', city: ' Santiago ' })).toBe(
      'Santiago'
    );
  });

  it('falls back instead of rendering stray separators', () => {
    expect(eventLocationLine({ venue: '', address: '', city: '' })).toBe(LOCATION_TBA);
  });
});

describe('eventLocationParts', () => {
  it('collapses the columns an organizer filled with the same word', () => {
    // What "address: Santiago" produces: the create route copies it into the
    // venue, and the city already defaults to Santiago.
    expect(eventLocationParts({ venue: 'Santiago', address: 'Santiago', city: 'Santiago' })).toEqual(
      ['Santiago']
    );
  });

  it('drops a city the address already spells out', () => {
    expect(
      eventLocationParts(
        { venue: 'Centro GAM', address: 'Av. B. O’Higgins 227, Santiago', city: 'Santiago' },
        ['city', 'address', 'venue']
      )
    ).toEqual(['Av. B. O’Higgins 227, Santiago', 'Centro GAM']);
  });

  it('keeps the parts that each say something, in the requested order', () => {
    expect(
      eventLocationParts({ venue: 'Santa Lucía', address: 'Bebush house 123', city: 'Santiago' }, [
        'city',
        'address',
        'venue',
      ])
    ).toEqual(['Santiago', 'Bebush house 123', 'Santa Lucía']);
  });

  it('does not treat a coincidental substring as the same place', () => {
    expect(eventLocationParts({ venue: 'Sala Serena', address: '', city: 'La Serena' })).toEqual([
      'Sala Serena',
      'La Serena',
    ]);
  });
});

describe('eventMapsUrl', () => {
  it('searches Maps for the deduplicated location', () => {
    expect(eventMapsUrl({ venue: 'Santiago', address: 'Santiago', city: 'Santiago' })).toBe(
      'https://www.google.com/maps/search/?api=1&query=Santiago'
    );
  });

  it('has nothing to link to when the location is empty', () => {
    expect(eventMapsUrl({ venue: '', address: '', city: '' })).toBeNull();
  });
});

describe('free events issue scannable tickets', () => {
  it('gives a free ticket the same QR payload as a paid one', () => {
    // Nothing about the payload depends on the event being paid: the same
    // token is emailed to the attendee and read back at the door.
    expect(ticketQrPayload('ISSUED', 'tok_free_event_demo')).toBe('DGO1.tok_free_event_demo');
  });
});
