import { cleanupCutoff, linklessShowWhere, parseRetentionDays, pastShowWhere } from '@/lib/event-cleanup';

describe('parseRetentionDays', () => {
  it('defaults to deleting as soon as an event is over', () => {
    expect(parseRetentionDays(undefined)).toBe(0);
    expect(parseRetentionDays('')).toBe(0);
    expect(parseRetentionDays('not a number')).toBe(0);
    expect(parseRetentionDays(-5)).toBe(0);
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
