import { prisma } from '@/lib/prisma';
import { showsInRangeWhere } from '@/lib/data/showFilters';
import { hasDirectLink } from '@/lib/data/showQuery';
import { absoluteUrl } from '@/lib/seo';
import { addDaysToKey, santiagoDateKey, santiagoMidnight } from '@/lib/weekend';
import {
  publishPoster,
  readTelegramCredentials,
  type DeliveryMode,
  type TelegramCredentials,
} from '@/lib/telegram/client';
import {
  buildCaption,
  buildFallbackText,
  cleanDescription,
  type PosterEvent,
} from '@/lib/telegram/format';

// Picks the one event to publish this run and records it.
//
// Priority, as specified: whatever falls in the coming Friday–Sunday goes
// first; everything else is ordered by how soon it starts. Nothing may return
// to the channel within a week of its last appearance.

/** How far ahead to consider. Beyond this nothing ever outranks nearer dates. */
const HORIZON_DAYS = 90;

/** The no-repeat guarantee. */
export const REPEAT_COOLDOWN_DAYS = 7;

/**
 * A post has to carry a real short description, so a listing whose blurb is a
 * stub is not publishable material — that also keeps placeholder/test rows off
 * the channel.
 */
const MIN_DESCRIPTION_CHARS = 40;

export type PosterCandidate = PosterEvent & {
  /** 0 = this weekend; otherwise 1 + whole days until it starts. */
  priority: number;
  isThisWeekend: boolean;
};

function daysBetweenKeys(fromKey: string, toKey: string): number {
  const asUtc = (key: string) => {
    const [year, month, day] = key.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((asUtc(toKey) - asUtc(fromKey)) / 86_400_000);
}

/**
 * The Friday–Sunday block in force for `todayKey`: the coming one on Mon–Thu,
 * and the one already under way on Fri/Sat/Sun.
 *
 * Deliberately not `weekendWindow()` from lib/weekend — that one is Saturday–
 * Sunday because it backs the site's /fin-de-semana page. The channel was
 * specified as Friday-inclusive, and widening the shared helper would silently
 * move the public page too.
 */
export function posterWeekendKeys(todayKey: string): { startKey: string; endKey: string } {
  const [year, month, day] = todayKey.split('-').map(Number);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay(); // 0=Sun … 6=Sat
  const offsetToFriday = dow === 0 ? -2 : dow === 6 ? -1 : 5 - dow;
  const startKey = addDaysToKey(todayKey, offsetToFriday);
  // Exclusive end: the Monday after.
  return { startKey, endKey: addDaysToKey(startKey, 3) };
}

/** Comparable identity for "the same event", across re-scrapes and repeat dates. */
export function titleKey(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function scoreCandidate(
  event: PosterEvent,
  now: Date
): { priority: number; isThisWeekend: boolean } {
  const todayKey = santiagoDateKey(now);
  const { startKey, endKey } = posterWeekendKeys(todayKey);

  if (!event.startsAt) return { priority: HORIZON_DAYS + 1, isThisWeekend: false };

  const eventKey = santiagoDateKey(event.startsAt);
  if (eventKey >= startKey && eventKey < endKey) return { priority: 0, isThisWeekend: true };

  // 1 + days away, so a same-day non-weekend event still ranks below the
  // weekend block but above everything further out.
  return { priority: 1 + Math.max(0, daysBetweenKeys(todayKey, eventKey)), isThisWeekend: false };
}

function isPublishable(event: PosterEvent): boolean {
  if (!event.title.trim()) return false;
  if (!event.imageUrl?.trim()) return false;
  if (!hasDirectLink({ sourceUrl: event.ticketUrl })) return false;
  return cleanDescription(event.description).length >= MIN_DESCRIPTION_CHARS;
}

async function loadShowCandidates(now: Date, horizon: Date): Promise<PosterEvent[]> {
  const rows = await prisma.show.findMany({
    where: {
      ...showsInRangeWhere(now, horizon),
      imageUrl: { not: null },
      NOT: { imageUrl: '' },
    },
    select: {
      id: true,
      title: true,
      description: true,
      startsAt: true,
      venue: true,
      imageUrl: true,
      sourceUrl: true,
      priceText: true,
      categories: true,
      theater: { select: { name: true, city: true } },
    },
    orderBy: { startsAt: 'asc' },
  });

  return rows.map((row) => ({
    source: 'show' as const,
    id: row.id,
    title: row.title,
    // `venue` is the room ("Sala de cine"); the theater is the place a reader
    // recognises, so the room only qualifies it.
    venue:
      row.venue && row.venue !== row.theater.name
        ? `${row.theater.name} — ${row.venue}`
        : row.theater.name,
    city: row.theater.city,
    startsAt: row.startsAt,
    description: row.description,
    imageUrl: row.imageUrl,
    ticketUrl: row.sourceUrl ?? '',
    priceText: row.priceText,
    categories: row.categories,
  }));
}

async function loadEventCandidates(now: Date, horizon: Date): Promise<PosterEvent[]> {
  const rows = await prisma.event.findMany({
    where: {
      status: 'PUBLISHED',
      isPublished: true,
      startsAt: { gte: now, lt: horizon },
      NOT: { coverImage: '' },
    },
    select: {
      id: true,
      title: true,
      description: true,
      shortDescription: true,
      startsAt: true,
      venue: true,
      city: true,
      coverImage: true,
      category: true,
    },
    orderBy: { startsAt: 'asc' },
  });

  return rows.map((row) => ({
    source: 'event' as const,
    id: row.id,
    title: row.title,
    venue: row.venue,
    city: row.city,
    startsAt: row.startsAt,
    description: row.shortDescription?.trim() || row.description,
    imageUrl: row.coverImage,
    // Native events sell on the site, so the direct ticket link is the event page.
    ticketUrl: absoluteUrl(`/events/${row.id}`),
    priceText: null,
    categories: [row.category],
  }));
}

/**
 * Orders candidates and drops everything ineligible. Exported so a dry run can
 * show the queue the next posts will come from.
 */
export function rankCandidates(
  events: PosterEvent[],
  now: Date,
  blocked: { ids: Set<string>; titles: Set<string> }
): PosterCandidate[] {
  const seenTitles = new Set<string>();
  const ranked: PosterCandidate[] = [];

  for (const event of events) {
    if (!isPublishable(event)) continue;
    if (blocked.ids.has(`${event.source}:${event.id}`)) continue;

    const key = titleKey(event.title);
    // A run of performances is many rows with one identity: post the nearest
    // date and let the rest wait, or a week of posts becomes one show.
    if (blocked.titles.has(key) || seenTitles.has(key)) continue;
    seenTitles.add(key);

    ranked.push({ ...event, ...scoreCandidate(event, now) });
  }

  return ranked.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    // Ticketed DondeGO events before scraped listings at equal urgency.
    if (a.source !== b.source) return a.source === 'event' ? -1 : 1;
    const aStart = a.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const bStart = b.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    if (aStart !== bStart) return aStart - bStart;
    return a.id.localeCompare(b.id);
  });
}

async function loadBlocklist(now: Date): Promise<{ ids: Set<string>; titles: Set<string> }> {
  const cutoff = new Date(now.getTime() - REPEAT_COOLDOWN_DAYS * 86_400_000);
  const recent = await prisma.telegramPost.findMany({
    where: { postedAt: { gte: cutoff } },
    select: { source: true, sourceId: true, title: true },
  });

  return {
    ids: new Set(recent.map((row) => `${row.source}:${row.sourceId}`)),
    titles: new Set(recent.map((row) => titleKey(row.title))),
  };
}

export type PosterRunResult = {
  status: 'posted' | 'dry-run' | 'skipped';
  reason?: string;
  candidateCount: number;
  selected?: {
    source: string;
    id: string;
    title: string;
    venue: string | null;
    startsAt: string | null;
    ticketUrl: string;
    imageUrl: string | null;
    priority: number;
    isThisWeekend: boolean;
  };
  caption?: string;
  messageId?: number;
  mode?: DeliveryMode;
  warnings?: string[];
  /** Titles queued behind the pick — useful when eyeballing a dry run. */
  upNext?: string[];
};

export type PosterRunOptions = {
  now?: Date;
  dryRun?: boolean;
  credentials?: TelegramCredentials;
};

export async function runTelegramPoster(options: PosterRunOptions = {}): Promise<PosterRunResult> {
  const now = options.now ?? new Date();
  const horizon = santiagoMidnight(addDaysToKey(santiagoDateKey(now), HORIZON_DAYS));

  const [shows, events, blocked] = await Promise.all([
    loadShowCandidates(now, horizon),
    loadEventCandidates(now, horizon),
    loadBlocklist(now),
  ]);

  const ranked = rankCandidates([...events, ...shows], now, blocked);
  const pick = ranked[0];

  if (!pick) {
    return {
      status: 'skipped',
      reason:
        'No eligible event: everything upcoming is either missing a poster, missing a direct ticket link, too thin to describe, or was already posted in the last week.',
      candidateCount: 0,
    };
  }

  const captionOptions = { isThisWeekend: pick.isThisWeekend };
  const caption = buildCaption(pick, captionOptions);
  const selected = {
    source: pick.source,
    id: pick.id,
    title: pick.title,
    venue: pick.venue,
    startsAt: pick.startsAt?.toISOString() ?? null,
    ticketUrl: pick.ticketUrl,
    imageUrl: pick.imageUrl,
    priority: pick.priority,
    isThisWeekend: pick.isThisWeekend,
  };
  const upNext = ranked.slice(1, 6).map((candidate) => candidate.title);

  if (options.dryRun) {
    return { status: 'dry-run', candidateCount: ranked.length, selected, caption, upNext };
  }

  const credentials = options.credentials ?? readTelegramCredentials();
  const result = await publishPoster(credentials, {
    imageUrl: pick.imageUrl,
    caption,
    fallbackText: buildFallbackText(pick, captionOptions),
  });

  // Recorded only after Telegram accepted it, so a failed send never burns the
  // event's week-long cooldown.
  await prisma.telegramPost.create({
    data: {
      source: pick.source,
      sourceId: pick.id,
      chatId: credentials.chatId,
      messageId: result.messageId,
      title: pick.title,
      startsAt: pick.startsAt,
    },
  });

  return {
    status: 'posted',
    candidateCount: ranked.length,
    selected,
    caption,
    messageId: result.messageId,
    mode: result.mode,
    warnings: result.warnings,
    upNext,
  };
}
