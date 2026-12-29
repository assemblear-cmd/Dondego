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
import { postAddress } from '@/lib/instagram/link';

// What the Instagram post says.
//
// The facts are the Telegram channel's facts (lib/poster/event); what differs
// is the medium. A caption carries no markup and no clickable link, so it sends
// the reader to the link in the profile and prints the event's short address
// (see ./link), it has room for the whole description rather than an excerpt,
// and it leans harder on hashtags because that is how a post is found at all
// here.

/** Instagram's own caption limit. */
export const CAPTION_LIMIT = 2200;

/** Below this a truncated description reads as noise, so it is dropped. */
const DESCRIPTION_MIN = 60;

/**
 * Instagram allows 30, but a wall of tags reads as spam and the engine gives
 * the tail of a long list nothing anyway.
 */
const MAX_HASHTAGS = 10;

/**
 * How many hashtags or mentions a description may bring of its own. Instagram
 * refuses the whole post past 30 hashtags or 20 mentions.
 */
const MAX_DESCRIPTION_TAGS = 20;

/** Discovery tags every DondeGO post carries, after the event's own. */
const DISCOVERY_HASHTAGS = [
  '#PanoramasSantiago',
  '#QueHacerEnSantiago',
  '#Panoramas',
  '#Chile',
];

export type InstagramPostOptions = {
  /** Set for the weekend bucket, which gets its own banner line. */
  isThisWeekend?: boolean;
  limit?: number;
};

export function instagramHashtags(event: PosterEvent, options: InstagramPostOptions = {}): string[] {
  const tags = ['#DondeGO', '#Santiago'];
  const push = (tag: string) => {
    if (tags.length < MAX_HASHTAGS && !tags.includes(tag)) tags.push(tag);
  };

  const category = categoryHashtag(event);
  if (category) push(category);
  if (options.isThisWeekend) push('#FinDeSemana');
  for (const tag of DISCOVERY_HASHTAGS) push(tag);

  return tags;
}

/**
 * The description with its paragraphs. The channel flattens it to one because
 * it only shows an excerpt; a whole description needs its line breaks.
 */
export function captionDescription(raw: string | null | undefined): string {
  let text = (raw ?? '')
    .replace(/<br\s*\/?>|<\/(?:p|div|li|h[1-6])>/gi, '\n')
    // Before the split, because a tag may run over several lines.
    .replace(/<[^>]+>/g, '')
    .split(/\r?\n/)
    .map((line) => cleanDescription(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  for (const [tag, sign] of [
    [/#(?=[\p{L}\p{N}_])/gu, '#'],
    [/@(?=[\p{L}\p{N}_])/gu, '@'],
  ] as const) {
    if (text.split(sign).length - 1 > MAX_DESCRIPTION_TAGS) text = text.replace(tag, '');
  }
  return text;
}

/**
 * The caption. Same shape as the channel post so the two read as one voice,
 * minus the markup Instagram would print literally.
 */
export function buildInstagramCaption(
  event: PosterEvent,
  options: InstagramPostOptions = {}
): string {
  const limit = options.limit ?? CAPTION_LIMIT;

  const head: string[] = [];
  if (options.isThisWeekend) head.push('🔥 ESTE FIN DE SEMANA');
  // Flattened, not escaped: a caption has no markup to escape into, so a
  // title that arrived from a CMS with tags in it would print them literally.
  head.push(`${leadEmoji(event)} ${cleanDescription(event.title)}`);

  const facts: string[] = [];
  const place = formatPlace(event);
  if (place) facts.push(`📍 ${place}`);
  const when = formatWhen(event.startsAt, event.source);
  if (when) facts.push(`🗓 ${when}`);
  const price = priceLine(event);
  if (price) facts.push(`🎟 ${price}`);

  // The address stands alone and uncut: the mirror also recognises its own
  // posts by it (postOnAccount in ./mirror).
  const tail = [
    `👉 ${ticketLabel(event)}: link en la bio`,
    `🔗 ${postAddress(event.id)}`,
    '',
    instagramHashtags(event, options).join(' '),
  ].join('\n');

  const fixed = [head.join('\n'), facts.join('\n'), tail].filter(Boolean);
  // Two extra newlines join the description into the body.
  const room = limit - fixed.join('\n\n').length - 2;

  const description = captionDescription(event.fullDescription || event.description);
  const blurb = room >= DESCRIPTION_MIN && description ? truncate(description, room) : '';

  return (blurb ? [...fixed.slice(0, -1), blurb, tail] : fixed).join('\n\n');
}
