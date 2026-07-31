import { describe, expect, it } from 'vitest';
import {
  UNDATED_SHOW_FRESHNESS_DAYS,
  daysAgo,
  listableShowWhere,
  showsInRangeWhere,
  upcomingShowWhere,
} from '@/lib/data/showFilters';
import { VANISHED_SHOW_DAYS, cleanupCutoff, vanishedShowWhere } from '@/lib/event-cleanup';
import { classifySource, isProblem, type SourceHealth } from '@/lib/data/sourceHealth';
import { buildAlertSummary } from '@/lib/scrapeAlert';

const NOW = new Date('2026-08-01T12:00:00.000Z');

describe('listable shows', () => {
  it('requires a live row with a link back to the source', () => {
    expect(listableShowWhere()).toEqual({
      isActive: true,
      sourceUrl: { not: null },
      NOT: { sourceUrl: '' },
    });
  });

  it('lists what is still to come, and undated entries only while re-confirmed', () => {
    const where = upcomingShowWhere(NOW);
    expect(where.isActive).toBe(true);
    expect(where.OR).toEqual([
      { startsAt: { gte: NOW } },
      {
        startsAt: null,
        endsAt: null,
        lastSeenAt: { gte: daysAgo(NOW, UNDATED_SHOW_FRESHNESS_DAYS) },
      },
    ]);
  });

  it('never lets a past show through a date window', () => {
    const horizon = new Date('2026-09-01T12:00:00.000Z');
    expect(showsInRangeWhere(NOW, horizon).startsAt).toEqual({ gte: NOW, lt: horizon });
    expect(showsInRangeWhere(NOW).startsAt).toEqual({ gte: NOW });
  });

  it('carries the source-link rule into every window', () => {
    for (const where of [upcomingShowWhere(NOW), showsInRangeWhere(NOW)]) {
      expect(where.sourceUrl).toEqual({ not: null });
      expect(where.NOT).toEqual({ sourceUrl: '' });
    }
  });
});

describe('vanished shows', () => {
  const cutoff = cleanupCutoff(NOW, VANISHED_SHOW_DAYS);

  it('retires live shows a scrape stopped returning', () => {
    expect(vanishedShowWhere(cutoff)).toMatchObject({
      isActive: true,
      lastSeenAt: { lt: cutoff },
    });
  });

  it('only trusts the absence when the venue itself scraped cleanly since', () => {
    // A venue whose own site is broken must keep its repertoire.
    expect(vanishedShowWhere(cutoff).theater).toEqual({
      lastScrapeOk: true,
      lastScrapedAt: { gte: cutoff },
    });
  });
});

describe('source health', () => {
  const scrapedAt = (hoursAgo: number) => new Date(NOW.getTime() - hoursAgo * 3_600_000);

  it('flags a source that raised an error', () => {
    expect(
      classifySource({ lastScrapedAt: scrapedAt(1), lastScrapeOk: false, listable: 12 }, NOW)
    ).toBe('failing');
  });

  it('flags a source the cron has not reached lately', () => {
    expect(
      classifySource({ lastScrapedAt: scrapedAt(72), lastScrapeOk: true, listable: 12 }, NOW)
    ).toBe('stale');
  });

  it('flags a source that scrapes fine but lists nothing', () => {
    expect(
      classifySource({ lastScrapedAt: scrapedAt(2), lastScrapeOk: true, listable: 0 }, NOW)
    ).toBe('empty');
  });

  it('flags a source that was never scraped', () => {
    expect(classifySource({ lastScrapedAt: null, lastScrapeOk: null, listable: 0 }, NOW)).toBe(
      'never'
    );
  });

  it('is healthy only when it ran recently and has events', () => {
    expect(
      classifySource({ lastScrapedAt: scrapedAt(6), lastScrapeOk: true, listable: 12 }, NOW)
    ).toBe('ok');
    expect(isProblem('ok')).toBe(false);
    for (const status of ['failing', 'stale', 'empty', 'never'] as const) {
      expect(isProblem(status)).toBe(true);
    }
  });

  it('honours a custom stale window', () => {
    expect(
      classifySource({ lastScrapedAt: scrapedAt(40), lastScrapeOk: true, listable: 3 }, NOW, 48)
    ).toBe('ok');
  });
});

describe('scrape alert', () => {
  const source = (slug: string, status: SourceHealth['status']): SourceHealth => ({
    slug,
    name: slug,
    adapter: null,
    lastScrapedAt: NOW,
    lastScrapeOk: status !== 'failing',
    lastError: null,
    status,
    listable: 0,
    missingSourceUrl: 0,
    unseen: 0,
  });

  it('says so plainly when everything is healthy', () => {
    expect(buildAlertSummary([], 12)).toBe('DondeGO scrape: all 12 sources healthy.');
  });

  it('groups the broken sources by what is wrong with them', () => {
    const summary = buildAlertSummary(
      [source('gam', 'failing'), source('municipal-santiago', 'failing'), source('matucana100', 'empty')],
      12
    );
    expect(summary).toBe(
      'DondeGO scrape: 3/12 sources need attention — failing: gam, municipal-santiago · empty: matucana100'
    );
  });
});
