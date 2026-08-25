import { PHOTO_CAPTION_LIMIT } from '@/lib/telegram/client';
import {
  categoryHashtag,
  cleanDescription,
  formatPlace,
  formatWhen,
  leadEmoji,
  priceLine,
  ticketLabel,
  truncate,
  type PosterEvent,
} from '@/lib/poster/event';

// Composition of the channel post. The caption carries everything the post is
// required to show — title, venue, short description and the ticket link — and
// the poster image itself is the photo the caption hangs off.
//
// Only the Telegram-specific half lives here. What the event *says* — its
// date, place, price wording and category emoji — is shared with the Instagram
// poster and lives in lib/poster/event.

// Re-exported because this module was the original home of all of it, and both
// the tests and the rest of the codebase still reach for it here.
export {
  cleanDescription,
  formatPlace,
  formatWhen,
  truncate,
  CATEGORY_EMOJI,
  CATEGORY_HASHTAG,
  type PosterEvent,
} from '@/lib/poster/event';

/** Room the description may take once the fixed lines are budgeted for. */
const DESCRIPTION_MAX = 320;
/** Below this a truncated description reads as noise, so it is dropped. */
const DESCRIPTION_MIN = 60;

/** Telegram's HTML mode only reserves these three. */
export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function hashtags(event: PosterEvent): string {
  const tags = ['#DondeGO', '#Santiago'];
  const category = categoryHashtag(event);
  if (category && !tags.includes(category)) tags.push(category);
  return tags.join(' ');
}

function link(url: string, label: string): string {
  // The href is attribute-quoted, so a literal quote in a scraped URL would
  // break out of it; encodeURI leaves an already-encoded URL alone.
  return `<a href="${encodeURI(url).replace(/"/g, '%22')}">${escapeHtml(label)}</a>`;
}

export type CaptionOptions = {
  /** Set for the weekend bucket, which gets its own banner line. */
  isThisWeekend?: boolean;
  limit?: number;
};

/**
 * Builds the post body. `limit` is honoured by shrinking the description —
 * every other line is required content and is never dropped.
 */
export function buildCaption(event: PosterEvent, options: CaptionOptions = {}): string {
  const limit = options.limit ?? PHOTO_CAPTION_LIMIT;

  const head: string[] = [];
  if (options.isThisWeekend) head.push('🔥 <b>ESTE FIN DE SEMANA</b>');
  head.push(`${leadEmoji(event)} <b>${escapeHtml(event.title.trim())}</b>`);

  const facts: string[] = [];
  const place = formatPlace(event);
  if (place) facts.push(`📍 ${escapeHtml(place)}`);
  const when = formatWhen(event.startsAt, event.source);
  if (when) facts.push(`🗓 ${escapeHtml(when)}`);
  const price = priceLine(event);
  if (price) facts.push(`🎟 ${escapeHtml(price)}`);

  const tail = `👉 ${link(event.ticketUrl, ticketLabel(event))}\n\n${hashtags(event)}`;
  const fixed = [head.join('\n'), facts.join('\n'), tail].filter(Boolean);
  // Two extra newlines join the description into the body.
  const room = Math.min(DESCRIPTION_MAX, limit - fixed.join('\n\n').length - 2);

  const description = cleanDescription(event.description);
  const blurb = room >= DESCRIPTION_MIN && description ? truncate(description, room) : '';

  const sections = blurb ? [fixed[0], fixed[1], escapeHtml(blurb), fixed[2]] : fixed;
  return sections.filter(Boolean).join('\n\n');
}

/**
 * Body for the text-only fallback. Same content; it keeps the caption budget
 * so a post reads identically however it had to be delivered.
 */
export function buildFallbackText(event: PosterEvent, options: CaptionOptions = {}): string {
  return buildCaption(event, options);
}
