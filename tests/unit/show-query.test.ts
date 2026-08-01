import { hasDirectLink, isShowInWindow, listableShowWhere, showWindowWhere } from '@/lib/data/showQuery';

const START = new Date('2026-08-01T04:00:00Z'); // Sat 00:00 Santiago
const END = new Date('2026-08-03T04:00:00Z'); // Mon 00:00 Santiago

describe('hasDirectLink', () => {
  it('accepts a link to the event itself', () => {
    expect(hasDirectLink({ sourceUrl: 'https://teatro.cl/obras/hamlet' })).toBe(true);
    expect(hasDirectLink({ sourceUrl: '/events/abc123' })).toBe(true);
  });

  it('rejects a missing or blank link', () => {
    expect(hasDirectLink({ sourceUrl: null })).toBe(false);
    expect(hasDirectLink({ sourceUrl: '   ' })).toBe(false);
    expect(hasDirectLink({})).toBe(false);
  });

  it("rejects the venue's homepage, which reaches no event", () => {
    expect(hasDirectLink({ sourceUrl: 'https://www.municipal.cl' })).toBe(false);
    expect(hasDirectLink({ sourceUrl: 'https://www.municipal.cl/' })).toBe(false);
    expect(hasDirectLink({ sourceUrl: 'https://www.gam.cl///' })).toBe(false);
  });

  it('accepts a homepage carrying an event query', () => {
    expect(hasDirectLink({ sourceUrl: 'https://tickets.cl/?event=4821' })).toBe(true);
  });

  it('rejects links that are not web addresses', () => {
    expect(hasDirectLink({ sourceUrl: 'javascript:alert(1)' })).toBe(false);
    expect(hasDirectLink({ sourceUrl: 'municipal.cl/evento/hamlet' })).toBe(false);
  });
});

describe('listableShowWhere', () => {
  it('only lists active rows that link to the event', () => {
    expect(listableShowWhere()).toEqual({
      isActive: true,
      sourceUrl: { not: null },
      NOT: { sourceUrl: '' },
    });
  });
});

describe('showWindowWhere', () => {
  it('matches shows starting inside the window and runs crossing into it', () => {
    expect(showWindowWhere(START, END)).toEqual({
      OR: [
        { startsAt: { gte: START, lt: END } },
        { startsAt: { lt: START }, endsAt: { gte: START } },
      ],
    });
  });
});

describe('isShowInWindow', () => {
  it('includes a show starting inside the window', () => {
    const show = { startsAt: new Date('2026-08-01T23:00:00Z'), endsAt: null };
    expect(isShowInWindow(show, START, END)).toBe(true);
  });

  it('includes a multi-day run that opened earlier and is still on', () => {
    const show = { startsAt: new Date('2026-07-10T20:00:00Z'), endsAt: new Date('2026-08-20T20:00:00Z') };
    expect(isShowInWindow(show, START, END)).toBe(true);
  });

  it('excludes a run that closed before the window', () => {
    const show = { startsAt: new Date('2026-07-10T20:00:00Z'), endsAt: new Date('2026-07-28T20:00:00Z') };
    expect(isShowInWindow(show, START, END)).toBe(false);
  });

  it('excludes shows after the window and undated ones', () => {
    expect(isShowInWindow({ startsAt: new Date('2026-08-05T20:00:00Z'), endsAt: null }, START, END)).toBe(false);
    expect(isShowInWindow({ startsAt: null, endsAt: null }, START, END)).toBe(false);
  });
});
