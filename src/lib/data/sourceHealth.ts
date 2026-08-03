import { prisma } from '@/lib/prisma';
import { daysAgo, listableShowWhere, upcomingShowWhere } from '@/lib/data/showFilters';

// Per-source scrape health. One read used by three surfaces: the CLI report
// (`npm run db:sources-health`), the alert the daily cron raises, and the
// /admin/sources page.

/** How long after its last successful run a source counts as stale. */
export const SOURCE_STALE_HOURS = 36;

export type SourceStatus =
  | 'ok' //      scraped recently, has upcoming events
  | 'empty' //   scraped fine, but the source lists nothing upcoming
  | 'stale' //   last run is older than SOURCE_STALE_HOURS
  | 'failing' // last run raised an error
  | 'never'; //  never scraped

export type SourceHealth = {
  slug: string;
  name: string;
  adapter: string | null;
  lastScrapedAt: Date | null;
  lastScrapeOk: boolean | null;
  lastError: string | null;
  status: SourceStatus;
  /** Shows that pass the listing rules — what the site actually shows. */
  listable: number;
  /** Live rows the listings reject for want of a source link. */
  missingSourceUrl: number;
  /** Live rows nothing has re-confirmed lately. */
  unseen: number;
};

export type SourceHealthReport = {
  generatedAt: Date;
  staleHours: number;
  sources: SourceHealth[];
  totals: {
    sources: number;
    ok: number;
    problems: number;
    listable: number;
    missingSourceUrl: number;
    unseen: number;
  };
};

/** Statuses that deserve someone's attention. */
export const PROBLEM_STATUSES: SourceStatus[] = ['failing', 'stale', 'never', 'empty'];

export function isProblem(status: SourceStatus): boolean {
  return PROBLEM_STATUSES.includes(status);
}

export function classifySource(
  source: { lastScrapedAt: Date | null; lastScrapeOk: boolean | null; listable: number },
  now: Date,
  staleHours = SOURCE_STALE_HOURS
): SourceStatus {
  if (source.lastScrapedAt == null) return 'never';
  if (source.lastScrapeOk === false) return 'failing';
  if (now.getTime() - source.lastScrapedAt.getTime() > staleHours * 60 * 60 * 1000) return 'stale';
  return source.listable > 0 ? 'ok' : 'empty';
}

export async function getSourceHealth(options: { now?: Date; staleHours?: number } = {}): Promise<SourceHealthReport> {
  const now = options.now ?? new Date();
  const staleHours = options.staleHours ?? SOURCE_STALE_HOURS;
  const unseenSince = daysAgo(now, 7);

  const theaters = await prisma.theater.findMany({
    where: { isActive: true },
    select: {
      slug: true,
      name: true,
      adapter: true,
      lastScrapedAt: true,
      lastScrapeOk: true,
      lastError: true,
      _count: {
        select: {
          shows: { where: upcomingShowWhere(now) },
        },
      },
      shows: {
        where: {
          isActive: true,
          OR: [
            { OR: [{ sourceUrl: null }, { sourceUrl: '' }] },
            { lastSeenAt: { lt: unseenSince } },
          ],
        },
        select: { sourceUrl: true, lastSeenAt: true },
      },
    },
    orderBy: { slug: 'asc' },
  });

  const sources: SourceHealth[] = theaters.map((theater) => {
    const listable = theater._count.shows;
    const missingSourceUrl = theater.shows.filter((s) => !s.sourceUrl?.trim()).length;
    const unseen = theater.shows.filter((s) => s.lastSeenAt < unseenSince).length;

    return {
      slug: theater.slug,
      name: theater.name,
      adapter: theater.adapter,
      lastScrapedAt: theater.lastScrapedAt,
      lastScrapeOk: theater.lastScrapeOk,
      lastError: theater.lastError,
      status: classifySource({ ...theater, listable }, now, staleHours),
      listable,
      missingSourceUrl,
      unseen,
    };
  });

  return {
    generatedAt: now,
    staleHours,
    sources,
    totals: {
      sources: sources.length,
      ok: sources.filter((s) => s.status === 'ok').length,
      problems: sources.filter((s) => isProblem(s.status)).length,
      listable: sources.reduce((sum, s) => sum + s.listable, 0),
      missingSourceUrl: sources.reduce((sum, s) => sum + s.missingSourceUrl, 0),
      unseen: sources.reduce((sum, s) => sum + s.unseen, 0),
    },
  };
}

/** Site-wide count of live shows the listings reject, by reason. */
export async function getHiddenShowCounts(now = new Date()) {
  const [missingSourceUrl, past, listable] = await Promise.all([
    prisma.show.count({ where: { isActive: true, OR: [{ sourceUrl: null }, { sourceUrl: '' }] } }),
    prisma.show.count({ where: { isActive: true, startsAt: { lt: now } } }),
    prisma.show.count({ where: listableShowWhere() }),
  ]);

  return { missingSourceUrl, past, listable };
}
