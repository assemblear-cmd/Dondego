import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';
import { boundedArray } from '@/lib/bounded-array';
import { createEventSchema } from '@/lib/validations';
import {
  adminPricingSchema,
  organizerTicketGenerateSchema,
  promotionCheckoutSchema,
  ticketCheckoutSchema,
} from '@/lib/organizer/validation';

// An array that is too long must be refused on its length alone: one issue, and
// none of its elements validated. With a plain z.array(...).max(n), zod still
// checks every element and keeps an issue for each bad one, so a long array of
// junk in a request body grows memory with its length.

const LONG = 5000;

function issuesAt(result: z.SafeParseReturnType<unknown, unknown>, path: (string | number)[]) {
  if (result.success) return [];
  const prefix = JSON.stringify(path).slice(0, -1);
  return result.error.issues.filter((issue) => JSON.stringify(issue.path).startsWith(prefix));
}

describe('boundedArray', () => {
  it('refuses an oversized array without looking at its elements', () => {
    const seen = vi.fn(() => true);
    const schema = boundedArray(z.string().refine(seen), { max: 3, maxMessage: 'Too many.' });

    const result = schema.safeParse(Array.from({ length: LONG }, () => 42));
    expect(result.success).toBe(false);
    expect(result.success ? [] : result.error.issues).toEqual([
      expect.objectContaining({ code: 'too_big', maximum: 3, message: 'Too many.', path: [] }),
    ]);
    expect(seen).not.toHaveBeenCalled();
  });

  it('behaves like z.array within the limit', () => {
    const schema = boundedArray(z.string().min(2), { min: 1, max: 3, minMessage: 'Need one.' });
    expect(schema.safeParse(['ab', 'cd'])).toEqual({ success: true, data: ['ab', 'cd'] });

    const bad = schema.safeParse(['ab', 'x']);
    expect(bad.success ? [] : bad.error.issues.map((i) => i.path)).toEqual([[1]]);

    const empty = schema.safeParse([]);
    expect(empty.success ? [] : empty.error.issues.map((i) => i.message)).toEqual(['Need one.']);

    const notArray = schema.safeParse('ab');
    expect(notArray.success ? [] : notArray.error.issues.map((i) => i.code)).toEqual([
      'invalid_type',
    ]);
  });
});

describe('request schemas refuse long arrays on length alone', () => {
  const junk = (n: number) => Array.from({ length: n }, () => ({}));

  it('checkout lines and attendee names', () => {
    const lines = ticketCheckoutSchema.safeParse({
      eventId: 'evt_1',
      buyerName: 'Ana',
      buyerEmail: 'ana@example.test',
      items: junk(LONG),
    });
    expect(issuesAt(lines, ['items'])).toHaveLength(1);

    const names = ticketCheckoutSchema.safeParse({
      eventId: 'evt_1',
      buyerName: 'Ana',
      buyerEmail: 'ana@example.test',
      items: [{ ticketTypeId: 'tt_1', quantity: 2, attendeeNames: Array(LONG).fill(7) }],
    });
    expect(issuesAt(names, ['items', 0, 'attendeeNames'])).toHaveLength(1);

    // An ordinary order still goes through.
    expect(
      ticketCheckoutSchema.safeParse({
        eventId: 'evt_1',
        buyerName: 'Ana',
        buyerEmail: 'ana@example.test',
        items: [{ ticketTypeId: 'tt_1', quantity: 2, attendeeNames: ['Ana', 'Leo'] }],
      }).success,
    ).toBe(true);
  });

  it('guest lists keep their messages', () => {
    const tooMany = organizerTicketGenerateSchema.safeParse({
      ticketTypeId: 'tt_1',
      guestNames: Array(LONG).fill(''),
    });
    expect(issuesAt(tooMany, ['guestNames']).map((i) => i.message)).toEqual([
      'Generate at most 20 tickets at a time.',
    ]);

    const none = organizerTicketGenerateSchema.safeParse({ ticketTypeId: 'tt_1', guestNames: [] });
    expect(issuesAt(none, ['guestNames']).map((i) => i.message)).toEqual([
      'Add at least one guest.',
    ]);
  });

  it('promotion services, event ticket types and admin pricing', () => {
    const services = promotionCheckoutSchema.safeParse({
      eventId: 'evt_1',
      serviceCodes: Array(LONG).fill(''),
    });
    expect(issuesAt(services, ['serviceCodes'])).toHaveLength(1);
    expect(promotionCheckoutSchema.parse({ eventId: 'evt_1' }).serviceCodes).toEqual([]);

    const event = createEventSchema.safeParse({ ticketTypes: junk(LONG) });
    expect(issuesAt(event, ['ticketTypes'])).toHaveLength(1);

    const pricing = adminPricingSchema.safeParse({ tiles: junk(LONG), services: junk(LONG) });
    expect(issuesAt(pricing, ['tiles'])).toHaveLength(1);
    expect(issuesAt(pricing, ['services'])).toHaveLength(1);
    expect(adminPricingSchema.parse({})).toEqual({ tiles: [], services: [] });
  });
});
