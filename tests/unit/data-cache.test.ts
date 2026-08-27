import { describe, expect, it } from 'vitest';
import { reviveDates } from '@/lib/data/cache';

// Next's data cache serializes what it stores, so every `Date` in a cached
// listing comes back as a string. Anything that then calls `.getTime()` or
// `.toISOString()` on it throws — which is a 500 on a cache hit only, the
// worst kind to find in production. These lock the revival rule down.

describe('reviveDates', () => {
  it('turns a serialized timestamp back into a Date', () => {
    const revived = reviveDates({ startsAt: '2026-09-01T21:00:00.000Z' });
    expect(revived.startsAt).toBeInstanceOf(Date);
    expect((revived.startsAt as unknown as Date).toISOString()).toBe('2026-09-01T21:00:00.000Z');
  });

  it('revives timestamps without milliseconds and with an offset', () => {
    expect(reviveDates('2026-09-01T21:00:00Z')).toBeInstanceOf(Date);
    expect(reviveDates('2026-09-01T21:00:00-04:00')).toBeInstanceOf(Date);
  });

  it('leaves text that merely contains a date alone', () => {
    // The guard that matters: a listing's own words are never rewritten.
    const show = {
      title: 'Concierto 2026-09-01T21:00:00.000Z en vivo',
      priceText: 'Desde $15.000',
      description: 'Funciones hasta 2026-09-30.',
    };
    expect(reviveDates(show)).toEqual(show);
  });

  it('leaves a plain date key alone — only full instants are timestamps', () => {
    // `getShowsForDate` keys on these, and a Date here would break the compare.
    expect(reviveDates('2026-09-01')).toBe('2026-09-01');
  });

  it('walks nested arrays and objects', () => {
    const revived = reviveDates({
      theaters: [{ name: 'Teatro Municipal', shows: [{ startsAt: '2026-09-01T21:00:00.000Z' }] }],
    });
    expect(revived.theaters[0].shows[0].startsAt).toBeInstanceOf(Date);
    expect(revived.theaters[0].name).toBe('Teatro Municipal');
  });

  it('keeps nulls, numbers and booleans as they were', () => {
    const show = { startsAt: null, priceCents: 15000, isFree: false, categories: ['concierto'] };
    expect(reviveDates(show)).toEqual(show);
  });

  it('passes an already-revived Date straight through', () => {
    const startsAt = new Date('2026-09-01T21:00:00.000Z');
    expect(reviveDates({ startsAt }).startsAt).toBe(startsAt);
  });
});
