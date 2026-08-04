import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { hasDirectLink } from '@/lib/data/showQuery';
import { deleteStoredCovers, isStoredEventCover } from '@/lib/storage/event-cover';

export const DEFAULT_EVENT_CLEANUP_RETENTION_DAYS = 0;
export const UNDATED_SHOW_RETENTION_DAYS = 30;

/**
 * How long a finished event keeps its poster. Longer than the row retention
 * above on purpose: the event row survives as history, and an organizer
 * looking back at last month's listing should still see its artwork. After
 * this the poster is dead weight — the public page 404s once the event is
 * COMPLETED, so nobody but the organizer can reach it.
 */
export const DEFAULT_EVENT_COVER_RETENTION_DAYS = 30;

/** Posters removed per run, so one cron invocation stays within its budget. */
const COVER_DELETE_BATCH = 200;

export type EventCleanupOptions = {
  dryRun?: boolean;
  now?: Date;
  retentionDays?: number;
  coverRetentionDays?: number;
};

export type EventCleanupResult = {
  cutoff: string;
  dryRun: boolean;
  retentionDays: number;
  shows: {
    matched: number;
    deleted: number;
    /** Of `matched`: rows that are over (ended before the cutoff). */
    pastMatched: number;
    /** Of `matched`: rows with no direct link to the event itself. */
    linklessMatched: number;
  };
  organizerEvents: {
    completed: number;
    completedMatched: number;
  };
  covers: {
    /** Finished events still holding a poster we stored. */
    matched: number;
    /** Posters removed from storage and cleared off the row. */
    deleted: number;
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
 * Ids of rows whose `sourceUrl` exists but only points at the venue's
 * homepage. `hasDirectLink` is URL-aware and SQL is not, so these are found by
 * reading the links back and filtering in memory — the table holds a few
 * hundred rows, and correctness beats a LIKE pattern here.
 */
async function homepageOnlyShowIds(): Promise<string[]> {
  const rows = await prisma.show.findMany({
    where: { sourceUrl: { not: null }, NOT: { sourceUrl: '' } },
    select: { id: true, sourceUrl: true },
  });
  return rows.filter((row) => !hasDirectLink(row)).map((row) => row.id);
}

function completableOrganizerEventWhere(now: Date): Prisma.EventWhereInput {
  return {
    endsAt: { lt: now },
    status: { in: ['APPROVED', 'PUBLISHED'] },
  };
}

/**
 * Finished events whose poster has outlived its usefulness. `completedAt` is
 * the anchor, since that is when the event left the public site; rows that
 * finished before the column existed fall back to `endsAt`. Cancelled and
 * archived events count as finished too — neither will be shown again.
 *
 * The `coverImage` filter here is only a cheap pre-filter: the column also
 * holds URLs an organizer pasted, which we must not delete. `isStoredEventCover`
 * makes that call once the rows are read.
 */
export function retiredCoverWhere(coverCutoff: Date): Prisma.EventWhereInput {
  return {
    status: { in: ['COMPLETED', 'CANCELLED', 'ARCHIVED'] },
    NOT: { coverImage: '' },
    OR: [
      { completedAt: { lt: coverCutoff } },
      { completedAt: null, endsAt: { lt: coverCutoff } },
    ],
  };
}

export async function runEventCleanup(options: EventCleanupOptions = {}): Promise<EventCleanupResult> {
  const now = options.now ?? new Date();
  const retentionDays = parseRetentionDays(
    options.retentionDays ?? process.env.EVENT_CLEANUP_RETENTION_DAYS
  );
  const cutoff = cleanupCutoff(now, retentionDays);
  const undatedCutoff = cleanupCutoff(now, Math.max(retentionDays, UNDATED_SHOW_RETENTION_DAYS));
  const coverRetentionDays = parseRetentionDays(
    options.coverRetentionDays ??
      process.env.EVENT_COVER_RETENTION_DAYS ??
      DEFAULT_EVENT_COVER_RETENTION_DAYS
  );
  const coverCutoff = cleanupCutoff(now, coverRetentionDays);
  const dryRun = options.dryRun ?? false;
  const showWhere = staleShowWhere(cutoff, undatedCutoff);
  const pastWhere = pastShowWhere(cutoff, undatedCutoff);
  const linklessWhere = linklessShowWhere();
  const completeWhere = completableOrganizerEventWhere(now);
  const coverWhere = retiredCoverWhere(coverCutoff);

  const [linklessCount, homepageOnlyIds, pastMatched, completedMatched] = await Promise.all([
    prisma.show.count({ where: linklessWhere }),
    homepageOnlyShowIds(),
    prisma.show.count({ where: pastWhere }),
    prisma.event.count({ where: completeWhere }),
  ]);

  // Homepage-only rows that are also over are already covered by `pastWhere`,
  // so the totals are counted off one combined query rather than added up.
  const deletableWhere: Prisma.ShowWhereInput = {
    OR: [showWhere, { id: { in: homepageOnlyIds } }],
  };
  const matchedShows = await prisma.show.count({ where: deletableWhere });
  const linklessMatched = linklessCount + homepageOnlyIds.length;

  // Read the covers before anything is written: the rows this pass acts on are
  // already finished, so the flip to COMPLETED below cannot add to them within
  // this run, and their posters are needed as values rather than as a count.
  const retiredCovers = (
    await prisma.event.findMany({
      where: coverWhere,
      select: { id: true, coverImage: true },
      orderBy: { completedAt: 'asc' },
      take: COVER_DELETE_BATCH,
    })
  ).filter((event) => isStoredEventCover(event.coverImage));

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
      covers: { matched: retiredCovers.length, deleted: 0 },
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

  // Storage first, database second. If the delete fails the row keeps its URL
  // and the next run retries; clearing the column first would strand the file
  // with nothing left pointing at it.
  const removed = new Set(await deleteStoredCovers(retiredCovers.map((event) => event.coverImage)));
  const clearedIds = retiredCovers
    .filter((event) => event.coverImage && removed.has(event.coverImage.trim()))
    .map((event) => event.id);

  if (clearedIds.length > 0) {
    // The poster is gone, so the row must stop pointing at it — every surface
    // that still lists a finished event falls back to the title poster when
    // `coverImage` is empty, rather than drawing a broken image.
    await prisma.event.updateMany({
      where: { id: { in: clearedIds } },
      data: { coverImage: '' },
    });
  }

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
    covers: { matched: retiredCovers.length, deleted: clearedIds.length },
  };
}
