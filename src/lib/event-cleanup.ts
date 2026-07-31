import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export const DEFAULT_EVENT_CLEANUP_RETENTION_DAYS = 0;
export const UNDATED_SHOW_RETENTION_DAYS = 30;
/**
 * A show the scraper stops returning is dead at the source. Give it a few
 * scrape cycles of grace — the daily cron means a week is seven chances.
 */
export const VANISHED_SHOW_DAYS = 7;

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
    vanishedMatched: number;
    vanished: number;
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

function staleShowWhere(cutoff: Date, undatedCutoff: Date): Prisma.ShowWhereInput {
  return {
    OR: [
      { endsAt: { lt: cutoff } },
      { endsAt: null, startsAt: { lt: cutoff } },
      { startsAt: null, endsAt: null, lastSeenAt: { lt: undatedCutoff } },
    ],
  };
}

/**
 * Shows a successful scrape has stopped returning: gone from the source, so
 * they must leave the site even though their date is still ahead. The theater
 * condition is the safety catch — a venue whose site is down keeps its
 * repertoire instead of having it silently retired.
 */
export function vanishedShowWhere(cutoff: Date): Prisma.ShowWhereInput {
  return {
    isActive: true,
    lastSeenAt: { lt: cutoff },
    theater: { lastScrapeOk: true, lastScrapedAt: { gte: cutoff } },
  };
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
  const undatedCutoff = cleanupCutoff(now, Math.max(retentionDays, UNDATED_SHOW_RETENTION_DAYS));
  const dryRun = options.dryRun ?? false;
  const showWhere = staleShowWhere(cutoff, undatedCutoff);
  const vanishedWhere = vanishedShowWhere(cleanupCutoff(now, VANISHED_SHOW_DAYS));
  const completeWhere = completableOrganizerEventWhere(now);

  const [matchedShows, vanishedMatched, completedMatched] = await Promise.all([
    prisma.show.count({ where: showWhere }),
    prisma.show.count({ where: vanishedWhere }),
    prisma.event.count({ where: completeWhere }),
  ]);

  if (dryRun) {
    return {
      cutoff: cutoff.toISOString(),
      dryRun,
      retentionDays,
      shows: { matched: matchedShows, deleted: 0, vanishedMatched, vanished: 0 },
      organizerEvents: {
        completed: 0,
        completedMatched,
      },
    };
  }

  const [deletedShows, vanishedShows, completedEvents] = await prisma.$transaction([
    prisma.show.deleteMany({ where: showWhere }),
    // Retired, not deleted: the row is the record that the source once listed
    // it, and re-appearing at the source flips it back on via the upsert.
    prisma.show.updateMany({ where: vanishedWhere, data: { isActive: false } }),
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
      vanishedMatched,
      vanished: vanishedShows.count,
    },
    organizerEvents: {
      completed: completedEvents.count,
      completedMatched,
    },
  };
}
