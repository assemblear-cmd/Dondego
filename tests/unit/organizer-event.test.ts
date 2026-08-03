import { ticketQrEnabled } from '@/lib/authz';
import { eventLocationLine, LOCATION_TBA } from '@/lib/event-display';
import { defaultEventSchedule, defaultScheduleFormValues } from '@/lib/organizer/defaults';
import { organizerEventCreateSchema } from '@/lib/organizer/validation';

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
  });

  it('falls back instead of rendering stray separators', () => {
    expect(eventLocationLine({ venue: '', address: '', city: '' })).toBe(LOCATION_TBA);
  });
});

describe('ticketQrEnabled', () => {
  it('is off for a free event published without the scanner add-on', () => {
    expect(ticketQrEnabled({ isFree: true, scannerAddonPaid: false })).toBe(false);
  });

  it('is on for paid events and for free events that bought the add-on', () => {
    expect(ticketQrEnabled({ isFree: false, scannerAddonPaid: false })).toBe(true);
    expect(ticketQrEnabled({ isFree: true, scannerAddonPaid: true })).toBe(true);
  });
});
