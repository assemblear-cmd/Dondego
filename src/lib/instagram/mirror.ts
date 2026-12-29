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
// Kept apart from the poster itself because the poster talks to Instagram and
// these rules are worth testing without it.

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
 * Whether one of the account's own captions already sells this event.
 *
 * `InstagramPost` is the mirror's memory, but it only knows what the mirror
 * itself published. A post put up by hand, or one whose database write failed,
 * is on the account all the same, and the ticket link in its caption says so.
 */
export function alreadyOnAccount(ticketUrl: string, captions: string[]): boolean {
  // Whole words: ".../fiesta" is not ".../fiesta-2".
  return captions.some((caption) => caption.split(/\s+/).includes(ticketUrl));
}

/** Whether the event falls in the Friday–Sunday block the channel banners. */
export function isThisWeekend(event: PosterEvent, now: Date): boolean {
  if (!event.startsAt) return false;
  const { startKey, endKey } = posterWeekendKeys(santiagoDateKey(now));
  const eventKey = santiagoDateKey(event.startsAt);
  return eventKey >= startKey && eventKey < endKey;
}
