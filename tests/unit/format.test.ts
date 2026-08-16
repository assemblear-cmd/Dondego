import { formatDate, formatTime } from '@/lib/format';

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
