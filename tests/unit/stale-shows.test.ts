import {
  MAX_RETIREMENT_PROBES,
  STALE_SHOW_GRACE_DAYS,
  canRetireShows,
  isGoneStatus,
  staleShowCutoff,
  vanishedShowWhere,
} from '@/lib/scrapers/staleShows';

// Taking a show off the site is the one thing a scrape does that a visitor
// notices by absence, so the rules that decide it are pinned here.

const RUN_START = new Date('2026-08-20T06:00:00.000Z');
const THEATER = 'th_test';

describe('staleShowCutoff', () => {
  it('puts the line a full grace period before the run started', () => {
    expect(staleShowCutoff(RUN_START).toISOString()).toBe('2026-08-17T06:00:00.000Z');
  });

  it('measures from the run, not from the clock', () => {
    // Every venue in one scan is judged against the same instant, however long
    // the scan takes to reach the last of them.
    const later = new Date('2026-08-20T06:45:00.000Z');
    expect(staleShowCutoff(RUN_START)).not.toEqual(staleShowCutoff(later));
  });

  it('takes an explicit grace period', () => {
    expect(staleShowCutoff(RUN_START, 1).toISOString()).toBe('2026-08-19T06:00:00.000Z');
    expect(staleShowCutoff(RUN_START, 0).toISOString()).toBe(RUN_START.toISOString());
  });

  it('defaults to three days — three consecutive misses of a daily cron', () => {
    expect(STALE_SHOW_GRACE_DAYS).toBe(3);
  });
});

describe('vanishedShowWhere', () => {
  it('matches only this venue’s live shows, unseen since the cutoff', () => {
    expect(vanishedShowWhere(THEATER, staleShowCutoff(RUN_START))).toEqual({
      theaterId: THEATER,
      isActive: true,
      lastSeenAt: { lt: new Date('2026-08-17T06:00:00.000Z') },
    });
  });

  it('never reaches past the venue it was given', () => {
    // A scrape speaks for one source. Without the scope, a venue whose adapter
    // broke would retire another venue's listings.
    expect(vanishedShowWhere(THEATER, staleShowCutoff(RUN_START)).theaterId).toBe(THEATER);
  });

  it('leaves shows the run just confirmed alone', () => {
    // The upsert stamps lastSeenAt with the run's start, which is later than
    // any cutoff derived from it, so a re-confirmed show cannot match.
    expect(RUN_START.getTime()).toBeGreaterThan(staleShowCutoff(RUN_START).getTime());
  });
});

describe('isGoneStatus', () => {
  it('accepts only the answers that mean the page does not exist', () => {
    expect(isGoneStatus(404)).toBe(true);
    expect(isGoneStatus(410)).toBe(true);
  });

  it('keeps a show whose page is merely refusing the crawler', () => {
    // Songkick answers 406 to two thirds of our requests and serves those same
    // pages to people; Teatro Oriente and Nescafé answer 403. Reading either as
    // "cancelled" would empty those venues.
    expect(isGoneStatus(403)).toBe(false);
    expect(isGoneStatus(406)).toBe(false);
    expect(isGoneStatus(429)).toBe(false);
  });

  it('keeps a show when the host is broken or unreachable', () => {
    expect(isGoneStatus(500)).toBe(false);
    expect(isGoneStatus(503)).toBe(false);
    // null is probeStatus saying it never got an answer at all.
    expect(isGoneStatus(null)).toBe(false);
  });

  it('keeps a show whose page is fine', () => {
    expect(isGoneStatus(200)).toBe(false);
    expect(isGoneStatus(301)).toBe(false);
  });
});

describe('canRetireShows', () => {
  it('retires nothing after a run that stored nothing', () => {
    // A broken adapter and a venue with no events look identical from here, and
    // during a site migration every URL can 404 at once — so the page check is
    // not on its own enough to condemn a catalogue.
    expect(canRetireShows(0)).toBe(false);
  });

  it('allows retirement once the run has stored something', () => {
    expect(canRetireShows(1)).toBe(true);
    expect(canRetireShows(57)).toBe(true);
  });
});

describe('MAX_RETIREMENT_PROBES', () => {
  it('bounds how many pages one venue may be asked about in a run', () => {
    expect(MAX_RETIREMENT_PROBES).toBeGreaterThan(0);
    expect(Number.isInteger(MAX_RETIREMENT_PROBES)).toBe(true);
  });
});
