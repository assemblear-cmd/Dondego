import { describe, expect, it } from 'vitest';
import { groupCalendarDays } from '@/lib/calendar-days';

// Read on 30 August 2026, mid-afternoon in Santiago (UTC-4).
const now = new Date('2026-08-30T18:00:00Z');

function show(startsAt: string, categories: string[] = ['concierto']) {
  return { id: startsAt, startsAt: new Date(startsAt), categories };
}

describe('groupCalendarDays', () => {
  it('files a run that opened last year under today, not its opening date', () => {
    const abonados = show('2025-06-11T15:00:00Z', ['deportes']);
    const days = groupCalendarDays([abonados], { now });

    expect(days.map((day) => day.key)).toEqual(['2026-08-30']);
    expect(days[0].categories[0].entries[0]).toEqual({ show: abonados, ongoing: true });
  });

  it('never opens on a day before the one it is read on', () => {
    const days = groupCalendarDays(
      [show('2025-06-11T15:00:00Z'), show('2026-03-18T15:00:00Z'), show('2026-09-16T23:00:00Z')],
      { now }
    );

    expect(days.map((day) => day.key)).toEqual(['2026-08-30', '2026-09-16']);
  });

  it('keeps a show that starts today on today, with its start time', () => {
    const tonight = show('2026-08-31T01:00:00Z'); // 21:00 on the 30th in Santiago
    const days = groupCalendarDays([tonight], { now });

    expect(days[0].key).toBe('2026-08-30');
    expect(days[0].categories[0].entries[0].ongoing).toBe(false);
  });

  it('leads a day with what opens on it and follows with the folded-in runs', () => {
    const running = show('2026-07-01T15:00:00Z');
    const tonight = show('2026-08-30T23:00:00Z');
    const days = groupCalendarDays([running, tonight], { now });

    expect(days[0].categories[0].entries.map((entry) => entry.show)).toEqual([tonight, running]);
  });

  it('groups the days it does keep by category, in taxonomy order', () => {
    const days = groupCalendarDays(
      [show('2026-09-01T23:00:00Z', ['obra-de-teatro']), show('2026-09-01T20:00:00Z', ['concierto'])],
      { now }
    );

    expect(days[0].categories.map((bucket) => bucket.category)).toEqual(['concierto', 'obra-de-teatro']);
  });

  it('dates each day at its own local midnight rather than at a show time', () => {
    const days = groupCalendarDays([show('2026-09-16T23:00:00Z')], { now });

    expect(days[0].date.toISOString()).toBe('2026-09-16T03:00:00.000Z');
  });

  it('files everything under the forced category when one filter is on', () => {
    const days = groupCalendarDays([show('2026-09-01T20:00:00Z', ['obra-de-teatro'])], {
      now,
      forcedCategory: 'cine',
    });

    expect(days[0].categories.map((bucket) => bucket.category)).toEqual(['cine']);
  });
});
