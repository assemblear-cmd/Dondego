import { describe, expect, it } from 'vitest';
import { DAY_MOSAIC_RANK, dayMosaicRank } from '@/lib/data/shows';
import { dateKeyRange } from '@/lib/weekend';

// The day being ranked against: 2 August 2026 in Santiago.
const range = dateKeyRange('2026-08-02');

function at(iso: string): Date {
  return new Date(iso);
}

describe('dayMosaicRank', () => {
  it('puts a one-off first', () => {
    expect(dayMosaicRank({ startsAt: at('2026-08-02T23:30:00Z'), endsAt: null }, range)).toBe(
      DAY_MOSAIC_RANK.onlyToday
    );
  });

  it('treats an event that starts and ends within the day as a one-off', () => {
    expect(
      dayMosaicRank({ startsAt: at('2026-08-02T23:30:00Z'), endsAt: at('2026-08-03T02:00:00Z') }, range)
    ).toBe(DAY_MOSAIC_RANK.onlyToday);
  });

  it('ranks an opening that carries on after this day', () => {
    expect(
      dayMosaicRank({ startsAt: at('2026-08-02T15:00:00Z'), endsAt: at('2026-09-30T22:00:00Z') }, range)
    ).toBe(DAY_MOSAIC_RANK.opensToday);
  });

  it('ranks a run that started earlier last — this is what repeated every day', () => {
    expect(
      dayMosaicRank({ startsAt: at('2026-07-01T22:00:00Z'), endsAt: at('2026-09-30T22:00:00Z') }, range)
    ).toBe(DAY_MOSAIC_RANK.ongoing);
  });

  it('ranks an undated listing last rather than letting it open the mosaic', () => {
    expect(dayMosaicRank({ startsAt: null, endsAt: null }, range)).toBe(DAY_MOSAIC_RANK.ongoing);
  });

  it('orders the three kinds so one-offs take the priority tiles', () => {
    const oneOff = { startsAt: at('2026-08-02T20:00:00Z'), endsAt: null };
    const opening = { startsAt: at('2026-08-02T18:00:00Z'), endsAt: at('2026-08-20T22:00:00Z') };
    const ongoing = { startsAt: at('2026-07-10T18:00:00Z'), endsAt: at('2026-08-20T22:00:00Z') };

    const ranked = [ongoing, opening, oneOff]
      .map((show) => ({ show, rank: dayMosaicRank(show, range) }))
      .sort((a, b) => a.rank - b.rank)
      .map((entry) => entry.show);

    expect(ranked).toEqual([oneOff, opening, ongoing]);
  });
});
