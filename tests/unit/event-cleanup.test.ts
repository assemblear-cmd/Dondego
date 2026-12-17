import { cleanupCutoff, linklessShowWhere, parseRetentionDays, pastShowWhere } from '@/lib/event-cleanup';

describe('parseRetentionDays', () => {
  // A finished show keeps its page, so its row must outlive the event: the
  // default is a year, not "the night it ended".
  it('defaults to keeping a finished event for a year', () => {
    expect(parseRetentionDays(undefined)).toBe(365);
    expect(parseRetentionDays('')).toBe(365);
    expect(parseRetentionDays('not a number')).toBe(365);
    expect(parseRetentionDays(-5)).toBe(365);
  });

  it('still allows deleting at once when asked to', () => {
    expect(parseRetentionDays(0)).toBe(0);
    expect(parseRetentionDays('0')).toBe(0);
  });

  it('honours an explicit retention window', () => {
    expect(parseRetentionDays('7')).toBe(7);
    expect(parseRetentionDays(2.9)).toBe(2);
  });
});

describe('cleanupCutoff', () => {
  it('is "now" with no retention configured', () => {
    const now = new Date('2026-08-01T12:00:00Z');
    expect(cleanupCutoff(now, 0).toISOString()).toBe(now.toISOString());
    expect(cleanupCutoff(now, 3).toISOString()).toBe('2026-07-29T12:00:00.000Z');
  });
});

describe('pastShowWhere', () => {
  it('matches shows that are over, by end date or by start date when there is no end', () => {
    const cutoff = new Date('2026-08-01T12:00:00Z');
    const undatedCutoff = new Date('2026-07-02T12:00:00Z');

    expect(pastShowWhere(cutoff, undatedCutoff)).toEqual({
      OR: [
        { endsAt: { lt: cutoff } },
        { endsAt: null, startsAt: { lt: cutoff } },
        { startsAt: null, endsAt: null, lastSeenAt: { lt: undatedCutoff } },
      ],
    });
  });
});

describe('linklessShowWhere', () => {
  it('matches rows with no direct link to the event', () => {
    expect(linklessShowWhere()).toEqual({ OR: [{ sourceUrl: null }, { sourceUrl: '' }] });
  });
});
