import {
  DATE_PAGE_DAYS_AHEAD,
  DATE_PAGE_DAYS_BACK,
  isDatePageKey,
  isExpiredDateKey,
} from '@/lib/calendar-window';
import { addDaysToKey } from '@/lib/weekend';

// A day page for every date that can be spelled is an endless corridor for a
// crawler, and walking it is what exhausted the host's compute allowance in
// November 2026. The window is what closes the corridor, so its edges are held
// here.

// Midday in Santiago on 17 December 2026.
const NOW = new Date('2026-12-17T15:00:00Z');
const TODAY = '2026-12-17';

describe('the days that have a page', () => {
  it('includes today', () => {
    expect(isDatePageKey(TODAY, NOW)).toBe(true);
  });

  it('reaches back far enough for a link shared last week', () => {
    expect(isDatePageKey(addDaysToKey(TODAY, -DATE_PAGE_DAYS_BACK), NOW)).toBe(true);
    expect(isDatePageKey(addDaysToKey(TODAY, -DATE_PAGE_DAYS_BACK - 1), NOW)).toBe(false);
  });

  it('reaches ahead as far as the window says and no further', () => {
    expect(isDatePageKey(addDaysToKey(TODAY, DATE_PAGE_DAYS_AHEAD), NOW)).toBe(true);
    expect(isDatePageKey(addDaysToKey(TODAY, DATE_PAGE_DAYS_AHEAD + 1), NOW)).toBe(false);
  });

  it('has no page for a date decades away in either direction', () => {
    expect(isDatePageKey('1990-01-01', NOW)).toBe(false);
    expect(isDatePageKey('2099-01-01', NOW)).toBe(false);
  });

  it('has no page for something that is not a date at all', () => {
    expect(isDatePageKey('2026-02-30', NOW)).toBe(false);
    expect(isDatePageKey('mañana', NOW)).toBe(false);
    expect(isDatePageKey(undefined, NOW)).toBe(false);
  });

  it('counts today in Santiago, not in UTC', () => {
    // 01:00 UTC on the 18th is still the evening of the 17th in Santiago, so
    // the far edge of the window has not moved on yet.
    const lateEvening = new Date('2026-12-18T01:00:00Z');
    expect(isDatePageKey(addDaysToKey(TODAY, DATE_PAGE_DAYS_AHEAD), lateEvening)).toBe(true);
    expect(isDatePageKey(addDaysToKey(TODAY, DATE_PAGE_DAYS_AHEAD + 1), lateEvening)).toBe(false);
  });
});

describe('the days that no longer have one', () => {
  it('starts where the window ends', () => {
    expect(isExpiredDateKey(addDaysToKey(TODAY, -DATE_PAGE_DAYS_BACK), NOW)).toBe(false);
    expect(isExpiredDateKey(addDaysToKey(TODAY, -DATE_PAGE_DAYS_BACK - 1), NOW)).toBe(true);
  });

  it('is never a day still to come, nor something that is not a date', () => {
    expect(isExpiredDateKey('2099-01-01', NOW)).toBe(false);
    expect(isExpiredDateKey('2026-02-30', NOW)).toBe(false);
  });
});
