import { dateKeyRange, santiagoOffset, weekendWindow } from '@/lib/weekend';

describe('weekendWindow', () => {
  it('returns the upcoming Saturday–Sunday before the weekend starts', () => {
    // Thu 2026-07-02 and Fri 2026-07-03 both point at Sat 07-04 / Sun 07-05.
    expect(weekendWindow('2026-07-02')).toEqual({ start: '2026-07-04', end: '2026-07-05' });
    expect(weekendWindow('2026-07-03')).toEqual({ start: '2026-07-04', end: '2026-07-05' });
  });

  it('keeps the current Saturday–Sunday window during the weekend', () => {
    expect(weekendWindow('2026-07-04')).toEqual({ start: '2026-07-04', end: '2026-07-05' });
    expect(weekendWindow('2026-07-05')).toEqual({ start: '2026-07-04', end: '2026-07-05' });
  });

  it('moves to the next Saturday–Sunday window after Sunday', () => {
    // Mon 2026-07-06 → Sat 07-11 / Sun 07-12.
    expect(weekendWindow('2026-07-06')).toEqual({ start: '2026-07-11', end: '2026-07-12' });
  });
});

describe('santiagoOffset', () => {
  it('tracks Chilean DST instead of assuming -04:00 all year', () => {
    // Chile is on -04:00 in the southern winter and -03:00 in summer.
    expect(santiagoOffset(new Date('2026-07-04T15:00:00Z'))).toBe('-04:00');
    expect(santiagoOffset(new Date('2026-01-10T15:00:00Z'))).toBe('-03:00');
  });
});

describe('dateKeyRange', () => {
  it('spans local midnight to local midnight in winter', () => {
    const range = dateKeyRange('2026-07-04');
    expect(range.start.toISOString()).toBe('2026-07-04T04:00:00.000Z');
    expect(range.endExclusive.toISOString()).toBe('2026-07-05T04:00:00.000Z');
  });

  it('spans local midnight to local midnight in summer', () => {
    const range = dateKeyRange('2026-01-10');
    expect(range.start.toISOString()).toBe('2026-01-10T03:00:00.000Z');
    expect(range.endExclusive.toISOString()).toBe('2026-01-11T03:00:00.000Z');
  });
});
