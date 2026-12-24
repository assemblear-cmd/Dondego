import { describe, expect, it } from 'vitest';
import {
  UNDATED_SHOW_FRESHNESS_DAYS,
  currentShowWhere,
  daysAgo,
  listableShowWhere,
  showsInRangeWhere,
  upcomingShowWhere,
} from '@/lib/data/showFilters';
import { isTestListing } from '@/lib/data/showQuery';
import { byNextDate, type ListedShow } from '@/lib/data/shows';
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

  it('lists what opens in the window and runs that are still going', () => {
    const horizon = new Date('2026-09-01T12:00:00.000Z');
    // The second branch is what keeps a month-long exhibition on every date
    // page it covers, instead of only the day it opened.
    expect(showsInRangeWhere(NOW, horizon).OR).toEqual([
      { startsAt: { gte: NOW, lt: horizon } },
      { startsAt: { lt: NOW }, endsAt: { gte: NOW } },
    ]);
    // An open-ended window keeps both branches, minus the upper bound.
    expect(showsInRangeWhere(NOW).OR).toEqual([
      { startsAt: { gte: NOW } },
      { startsAt: { lt: NOW }, endsAt: { gte: NOW } },
    ]);
  });

  it('never lets a show with no end date linger past its opening day', () => {
    // `endsAt: { gte: NOW }` cannot match a null, so a show that started
    // earlier and recorded no end date stays out; only a run whose end date
    // reaches into the window is carried forward.
    const branches = showsInRangeWhere(NOW).OR as { endsAt?: unknown }[];
    expect(branches[1].endsAt).toEqual({ gte: NOW });
  });

  it('carries the source-link rule into every window', () => {
    for (const where of [upcomingShowWhere(NOW), showsInRangeWhere(NOW)]) {
      expect(where.sourceUrl).toEqual({ not: null });
      expect(where.NOT).toEqual({ sourceUrl: '' });
    }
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

describe('what is still on', () => {
  it('includes a run under way, which has a start behind it and an end ahead', () => {
    expect(currentShowWhere(NOW).OR).toContainEqual({
      startsAt: { lt: NOW },
      endsAt: { gte: NOW },
    });
    // And everything the upcoming rule already kept.
    for (const branch of upcomingShowWhere(NOW).OR as object[]) {
      expect(currentShowWhere(NOW).OR).toContainEqual(branch);
    }
  });

  it('orders a run by the day it closes, not the day it opened', () => {
    const entry = (title: string, startsAt: string, endsAt: string | null) =>
      ({ title, startsAt: new Date(startsAt), endsAt: endsAt && new Date(endsAt) }) as ListedShow;
    const listing = [
      entry('Abono anual', '2026-01-10T12:00:00Z', '2026-12-31T12:00:00Z'),
      entry('Concierto', '2026-08-05T23:00:00Z', null),
      entry('Últimos días', '2026-06-01T12:00:00Z', '2026-08-03T12:00:00Z'),
    ];
    expect(listing.sort(byNextDate(NOW)).map((show) => show.title)).toEqual([
      'Últimos días',
      'Concierto',
      'Abono anual',
    ]);
  });
});

describe("a platform's own test entry", () => {
  it('is recognised by its name', () => {
    for (const title of ['Evento TEST MENTA', 'evento de prueba', 'Test evento 2', 'TEST', 'prueba 3']) {
      expect([title, isTestListing({ title })]).toEqual([title, true]);
    }
  });

  it('is not confused with an evening that uses the word', () => {
    for (const title of [
      'Test Drive BMW',
      'Prueba de sonido abierta',
      'The Testaments',
      'Evento Goth',
      'La prueba',
    ]) {
      expect([title, isTestListing({ title })]).toEqual([title, false]);
    }
  });
});
