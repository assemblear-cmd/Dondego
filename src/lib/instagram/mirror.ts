import type { PosterEvent } from '@/lib/poster/event';
import { posterWeekendKeys } from '@/lib/telegram/poster';
import { santiagoDateKey } from '@/lib/weekend';

// Which event the Instagram run carries over, and when it refuses to carry one.
//
// The Instagram poster does not pick events. The Telegram channel picks them —
// that pipeline already encodes what "the next poster" means (this weekend
// first, then by how soon, nothing repeated inside a week), and a second,
// independent selection would put two different events on the two channels on
// the same day. So this mirrors, and these are the mirror's rules.
//
// Kept apart from the poster itself because the poster opens a browser and
// these rules are worth testing without one.

/**
 * How far back the mirror will reach. The channel posts every six hours, so a
 * mirror that has been down for a week must not wake up and publish its whole
 * backlog — it picks up from the recent past and lets the rest go.
 */
export const MIRROR_WINDOW_HOURS = 30;

export type MirrorRow = {
  source: string;
  sourceId: string;
  title: string;
  startsAt: Date | null;
  postedAt: Date;
};

/**
 * The channel post to carry over, or null when there is nothing to do — which
 * is the normal outcome for most runs and is not a failure.
 */
export function pickMirrorTarget(
  channelPosts: MirrorRow[],
  alreadyMirrored: Set<string>,
  now: Date,
  windowHours = MIRROR_WINDOW_HOURS
): MirrorRow | null {
  const cutoff = now.getTime() - windowHours * 3_600_000;

  const ordered = [...channelPosts].sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime());
  for (const row of ordered) {
    if (row.postedAt.getTime() < cutoff) continue;
    if (alreadyMirrored.has(`${row.source}:${row.sourceId}`)) continue;
    // An event that has already begun is not worth an ad, and an Instagram
    // post sits in a profile grid long after a channel message has scrolled by.
    if (row.startsAt && row.startsAt.getTime() <= now.getTime()) continue;
    return row;
  }
  return null;
}

/**
 * Whether Instagram has already had its post for the day.
 *
 * The channel publishes every six hours and this mirror follows it, so without
 * a ceiling one day on the channel would be four posts on Instagram. One a day
 * is the deliberate rate: it is what the account would plausibly do by hand,
 * and it is the pace that keeps the run from reading as a bot.
 *
 * The day is Santiago's, not UTC's — the account, the events and the audience
 * are all there, and a UTC day would cut the evening in half.
 */
export function alreadyPostedToday(lastPostedAt: Date | null, now: Date): boolean {
  if (!lastPostedAt) return false;
  return santiagoDateKey(lastPostedAt) === santiagoDateKey(now);
}

/** Whether the event falls in the Friday–Sunday block the channel banners. */
export function isThisWeekend(event: PosterEvent, now: Date): boolean {
  if (!event.startsAt) return false;
  const { startKey, endKey } = posterWeekendKeys(santiagoDateKey(now));
  const eventKey = santiagoDateKey(event.startsAt);
  return eventKey >= startKey && eventKey < endKey;
}
