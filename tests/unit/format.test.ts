import { formatDate, formatShowDateTime, formatShowTime, formatTime } from '@/lib/format';

describe('formatDate', () => {
  const isoString = '2025-07-04T18:00:00.000Z';
  const dateObj = new Date(isoString);

  it('accepts a Date object and returns a non-empty string', () => {
    const result = formatDate(dateObj);
    expect(result).toBeTruthy();
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
  });

  it('accepts an ISO string and returns a non-empty string', () => {
    const result = formatDate(isoString);
    expect(result).toBeTruthy();
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
  });

  it('produces the same output for equivalent Date and ISO string', () => {
    expect(formatDate(dateObj)).toBe(formatDate(isoString));
  });

  it('includes the year in the output', () => {
    // 2025-07-04 — year 2025 should appear
    const result = formatDate('2025-07-04T12:00:00.000Z');
    expect(result).toContain('2025');
  });
});

describe('formatTime', () => {
  const isoMorning = '2025-07-04T14:30:00.000Z'; // 14:30 UTC
  const dateObj = new Date(isoMorning);

  it('accepts a Date object and returns a non-empty string', () => {
    const result = formatTime(dateObj);
    expect(result).toBeTruthy();
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
  });

  it('accepts an ISO string and returns a non-empty string', () => {
    const result = formatTime(isoMorning);
    expect(result).toBeTruthy();
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
  });

  it('produces the same output for equivalent Date and ISO string', () => {
    expect(formatTime(dateObj)).toBe(formatTime(isoMorning));
  });

  it('includes AM or PM (12-hour format)', () => {
    const result = formatTime('2025-07-04T10:00:00.000Z');
    expect(result).toMatch(/AM|PM/i);
  });

  it('reads Spanish times off a 24-hour clock', () => {
    // Intl's own es-CL default is "7:30 p. m."; Chile writes 19:30.
    expect(formatTime('2026-08-14T23:30:00.000Z', 'es')).toBe('19:30');
    expect(formatTime('2026-08-15T13:05:00.000Z', 'es')).toBe('09:05');
  });
});

// A source that printed only a date leaves its show on Santiago midnight.
// Rendering that as "· 00:00" told 42 listings' readers a showtime nobody
// published — San Ginés prints "Funciones 20:00", Ticketplus "🕗 20:00 horas".
// The offsets below are Chile's two: −04 in August, −03 under summer time.
const MIDNIGHT_WINTER = '2026-08-22T04:00:00.000Z';
const MIDNIGHT_SUMMER = '2026-12-18T03:00:00.000Z';
const EVENING_WINTER = '2026-08-22T23:30:00.000Z';
const EVENING_SUMMER = '2026-12-18T22:30:00.000Z';

describe('formatShowTime', () => {
  it('gives no time when the instant is Santiago midnight', () => {
    expect(formatShowTime(MIDNIGHT_WINTER, 'es')).toBeNull();
  });

  it('holds across the summer-time change', () => {
    // Both are local midnight; only the UTC offset differs, so a rule written
    // against UTC hours would pass one of these and fail the other.
    expect(formatShowTime(MIDNIGHT_SUMMER, 'es')).toBeNull();
    expect(formatShowTime(EVENING_SUMMER, 'es')).toBe('19:30');
  });

  it('gives the time whenever the source printed one', () => {
    expect(formatShowTime(EVENING_WINTER, 'es')).toBe('19:30');
    expect(formatShowTime(new Date(EVENING_WINTER), 'es')).toBe('19:30');
  });

  it('is midnight in Santiago that counts, not midnight in UTC', () => {
    // 00:00 UTC on this date is 20:00 the previous evening in Santiago — a real
    // showtime, and one the old reading would have kept while dropping nothing.
    expect(formatShowTime('2026-08-22T00:00:00.000Z', 'es')).toBe('20:00');
  });
});

describe('formatShowDateTime', () => {
  it('prints the date alone when there is no time to print', () => {
    const line = formatShowDateTime(MIDNIGHT_WINTER, 'es');
    expect(line).toBe(formatDate(MIDNIGHT_WINTER, 'es'));
    expect(line).not.toContain('·');
    expect(line).not.toContain('00:00');
  });

  it('prints date and time when the source gave one', () => {
    expect(formatShowDateTime(EVENING_WINTER, 'es')).toBe(
      `${formatDate(EVENING_WINTER, 'es')} · 19:30`
    );
  });
});
