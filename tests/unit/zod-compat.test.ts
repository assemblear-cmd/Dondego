// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { loginSchema, registerSchema } from '@/lib/validations';
import {
  adminPricingSchema,
  moderationActionSchema,
  organizerEventSchema,
  organizerEventUpdateSchema,
  organizerTicketGenerateSchema,
  payoutRequestSchema,
  ticketCheckoutSchema,
  ticketTypeCreateSchema,
  ticketTypeUpdateSchema,
} from '@/lib/organizer/validation';
import { coverImageSchema } from '@/lib/cover-image';

// What the API says when a request does not validate. Routes return the first
// issue's message to the browser and the mobile app, so the wording is part of
// the contract. Every expected string below is what zod 3 produced for the same
// input; the zod 4 upgrade keeps it through the error map in src/lib/zod.ts.

function firstMessage(schema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string }[] } } }, input: unknown) {
  const result = schema.safeParse(input);
  expect(result.success).toBe(false);
  return result.error!.issues[0].message;
}

describe('validation messages keep their wording', () => {
  it.each([
    ['a missing field', registerSchema, {}, 'Required'],
    ['a short string', registerSchema, { name: 'x' }, 'String must contain at least 2 character(s)'],
    ['a long string', organizerEventSchema, { title: 'abc'.repeat(3000) }, 'String must contain at most 140 character(s)'],
    ['a value of the wrong type', registerSchema, { name: 0 }, 'Expected string, received number'],
    ['a bad email', loginSchema, { email: 'not-an-email', password: 'x' }, 'Invalid email'],
    ['a missing choice', moderationActionSchema, {}, 'Required'],
    [
      'an unknown choice',
      moderationActionSchema,
      { action: 'x' },
      "Invalid enum value. Expected 'approve' | 'reject' | 'archive' | 'complete', received 'x'",
    ],
    [
      'a choice of the wrong type',
      moderationActionSchema,
      { action: 0 },
      "Expected 'approve' | 'reject' | 'archive' | 'complete', received number",
    ],
    ['a fraction where a whole number goes', ticketTypeCreateSchema, { name: 'VIP', price: 0, quantity: 1.5 }, 'Expected integer, received float'],
    ['text where a number goes', ticketTypeCreateSchema, { name: 'VIP', price: 'abc', quantity: 1 }, 'Expected number, received nan'],
    ['zero where it must be positive', payoutRequestSchema, { eventId: 'e', amountClp: 0 }, 'Number must be greater than 0'],
    ['an empty list', ticketCheckoutSchema, { eventId: 'e', buyerName: 'Ana', buyerEmail: 'a@b.co', items: [] }, 'Array must contain at least 1 element(s)'],
    ['a list item of the wrong type', adminPricingSchema, { tiles: [1] }, 'Expected object, received number'],
    ['a value no union branch takes', organizerEventSchema, { title: 'x', shortDescription: 0 }, 'Invalid input'],
  ])('%s', (_case, schema, input, message) => {
    expect(firstMessage(schema, input)).toBe(message);
  });

  it('a message written into a schema still wins', () => {
    expect(firstMessage(organizerTicketGenerateSchema, { ticketTypeId: 't', guestNames: [] })).toBe('Add at least one guest.');
    expect(firstMessage(coverImageSchema, 'javascript:alert(1)')).toBe('Enter a valid image URL or upload a poster image.');
  });
});

describe('email addresses', () => {
  // Accepted and refused exactly as before the upgrade.
  it.each([
    ['a@b.co', true],
    ['first.last+tag@sub.example.cl', true],
    ["o'brien@example.com", true],
    ['user@xn--80ak6aa92e.com', true],
    ['USER@EXAMPLE.COM', true],
    [' user@example.com ', true],
    ['user@localhost', false],
    ['user@[127.0.0.1]', false],
    ['"quoted"@example.com', false],
    ['ñandú@example.cl', false],
    ['.user@example.com', false],
    ['us..er@example.com', false],
    ['user@example.com.', false],
    ['user name@example.com', false],
  ])('%s → %s', (email, accepted) => {
    expect(loginSchema.safeParse({ email, password: 'x' }).success).toBe(accepted);
  });
});

describe('editing fills in no defaults', () => {
  // zod 4 applies .default() even under .partial(); an edit that names one
  // field must not reset the others to their create-time defaults.
  it('a ticket type edit leaves status and currency alone', () => {
    expect(ticketTypeUpdateSchema.parse({ name: 'VIP' })).toEqual({ name: 'VIP' });
  });

  it('an event edit leaves the category and paid/free switch alone', () => {
    expect(organizerEventUpdateSchema.parse({ title: 'New title' })).toEqual({ title: 'New title' });
  });

  it('creating still fills the defaults in', () => {
    expect(ticketTypeCreateSchema.parse({ name: 'VIP', price: 0, quantity: 1 })).toMatchObject({
      currency: 'CLP',
      status: 'ACTIVE',
    });
    expect(organizerEventSchema.parse({ title: 'x' })).toMatchObject({ category: 'otros', eventType: 'free' });
  });
});

describe('oversized lists', () => {
  it('stop at the first element past the limit instead of parsing all of them', () => {
    const result = organizerTicketGenerateSchema.safeParse({
      ticketTypeId: 't',
      guestNames: Array.from({ length: 300_000 }, () => ({})),
    });
    expect(result.success).toBe(false);
    expect(result.error!.issues).toHaveLength(1);
    expect(result.error!.issues[0].message).toBe('Generate at most 20 tickets at a time.');
  });
});
