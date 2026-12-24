import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { hasDirectLink, isTestListing } from '@/lib/data/showQuery';

/**
 * How long a finished show's row is kept.
 *
 * It used to be zero: a show was deleted the night it ended, and its page —
 * which search engines had only just indexed — answered 404 from then on. The
 * page now stays up marked as finished (src/app/[locale]/shows/[id]/page.tsx),
 * so the row has to outlive the event. A year covers the period in which
 * anyone still arrives looking for it; after that the row goes.
 *
 * No listing depends on this: every one of them filters on the dates itself
 * (src/lib/data/showFilters.ts).
 */
export const DEFAULT_EVENT_CLEANUP_RETENTION_DAYS = 365;
export const UNDATED_SHOW_RETENTION_DAYS = 30;

export type EventCleanupOptions = {
  dryRun?: boolean;
  now?: Date;
  retentionDays?: number;
};

export type EventCleanupResult = {
  cutoff: string;
  dryRun: boolean;
  retentionDays: number;
  shows: {
    matched: number;
    deleted: number;
    /** Of `matched`: rows that ended before the cutoff, i.e. past retention. */
    pastMatched: number;
    /** Of `matched`: rows with no direct link to the event, or a platform's own test. */
    linklessMatched: number;
  };
  organizerEvents: {
    completed: number;
    completedMatched: number;
  };
};

export function parseRetentionDays(value: string | number | undefined | null): number {
  if (value == null || value === '') return DEFAULT_EVENT_CLEANUP_RETENTION_DAYS;
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return DEFAULT_EVENT_CLEANUP_RETENTION_DAYS;
  return Math.floor(parsed);
}

export function cleanupCutoff(now: Date, retentionDays: number): Date {
  return new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);
}

export function pastShowWhere(cutoff: Date, undatedCutoff: Date): Prisma.ShowWhereInput {
  return {
    OR: [
      { endsAt: { lt: cutoff } },
      { endsAt: null, startsAt: { lt: cutoff } },
      { startsAt: null, endsAt: null, lastSeenAt: { lt: undatedCutoff } },
    ],
  };
}

/**
 * Rows with no direct link to the event. Without one the tile can only send
 * the visitor to the venue's homepage, so the entry is not an event listing —
 * it is dead weight, and it is deleted rather than hidden. The scraper stopped
 * storing these (src/lib/scrapers/index.ts), this clears what is already there.
 */
export function linklessShowWhere(): Prisma.ShowWhereInput {
  return { OR: [{ sourceUrl: null }, { sourceUrl: '' }] };
}

function staleShowWhere(cutoff: Date, undatedCutoff: Date): Prisma.ShowWhereInput {
  return { OR: [pastShowWhere(cutoff, undatedCutoff), linklessShowWhere()] };
}

/**
 * Ids of rows that were never an event listing, whatever their dates: the
 * `sourceUrl` exists but only points at the venue's homepage, or the entry is a
 * platform's own test. `hasDirectLink` is URL-aware and SQL is not, so these
 * are found by reading the rows back and filtering in memory — the table holds
 * a few hundred, and correctness beats a LIKE pattern here.
 */
async function deadWeightShowIds(): Promise<string[]> {
  const rows = await prisma.show.findMany({
    where: { sourceUrl: { not: null }, NOT: { sourceUrl: '' } },
    select: { id: true, sourceUrl: true, title: true },
  });
  return rows.filter((row) => !hasDirectLink(row) || isTestListing(row)).map((row) => row.id);
}

function completableOrganizerEventWhere(now: Date): Prisma.EventWhereInput {
  return {
    endsAt: { lt: now },
    status: { in: ['APPROVED', 'PUBLISHED'] },
  };
}

export async function runEventCleanup(options: EventCleanupOptions = {}): Promise<EventCleanupResult> {
  const now = options.now ?? new Date();
  const retentionDays = parseRetentionDays(
    options.retentionDays ?? process.env.EVENT_CLEANUP_RETENTION_DAYS
  );
  const cutoff = cleanupCutoff(now, retentionDays);
  // Undated rows keep their own, shorter clock. They are not finished events —
  // nothing says when they were — only entries the scraper stopped confirming,
  // and the retention above is about pages worth keeping, which these are not.
  const undatedCutoff = cleanupCutoff(now, UNDATED_SHOW_RETENTION_DAYS);
  const dryRun = options.dryRun ?? false;
  const showWhere = staleShowWhere(cutoff, undatedCutoff);
  const pastWhere = pastShowWhere(cutoff, undatedCutoff);
  const linklessWhere = linklessShowWhere();
  const completeWhere = completableOrganizerEventWhere(now);

  const [linklessCount, deadWeightIds, pastMatched, completedMatched] = await Promise.all([
    prisma.show.count({ where: linklessWhere }),
    deadWeightShowIds(),
    prisma.show.count({ where: pastWhere }),
    prisma.event.count({ where: completeWhere }),
  ]);

  // Dead-weight rows that are also over are already covered by `pastWhere`,
  // so the totals are counted off one combined query rather than added up.
  const deletableWhere: Prisma.ShowWhereInput = {
    OR: [showWhere, { id: { in: deadWeightIds } }],
  };
  const matchedShows = await prisma.show.count({ where: deletableWhere });
  const linklessMatched = linklessCount + deadWeightIds.length;

  if (dryRun) {
    return {
      cutoff: cutoff.toISOString(),
      dryRun,
      retentionDays,
      shows: { matched: matchedShows, deleted: 0, pastMatched, linklessMatched },
      organizerEvents: {
        completed: 0,
        completedMatched,
      },
    };
  }

  const [deletedShows, completedEvents] = await prisma.$transaction([
    prisma.show.deleteMany({ where: deletableWhere }),
    prisma.event.updateMany({
      where: completeWhere,
      data: {
        status: 'COMPLETED',
        isPublished: false,
        completedAt: now,
      },
    }),
  ]);

  return {
    cutoff: cutoff.toISOString(),
    dryRun,
    retentionDays,
    shows: {
      matched: matchedShows,
      deleted: deletedShows.count,
      pastMatched,
      linklessMatched,
    },
    organizerEvents: {
      completed: completedEvents.count,
      completedMatched,
    },
  };
}
