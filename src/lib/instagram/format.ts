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

// What the Instagram post says.
//
// The facts are the Telegram channel's facts (lib/poster/event); what differs
// is the medium. Instagram captions carry no markup and no clickable link, so
// the ticket URL is shown as bare text next to the bio pointer that actually
// works, and the caption leans harder on hashtags because that is how a post
// is found at all here.

/** Instagram's own caption limit. */
export const CAPTION_LIMIT = 2200;

/** Room the description may take. Long captions are collapsed behind "more". */
const DESCRIPTION_MAX = 600;
/** Below this a truncated description reads as noise, so it is dropped. */
const DESCRIPTION_MIN = 60;

/**
 * Instagram allows 30, but a wall of tags reads as spam and the engine gives
 * the tail of a long list nothing anyway.
 */
const MAX_HASHTAGS = 10;

/** Discovery tags every DondeGO post carries, after the event's own. */
const DISCOVERY_HASHTAGS = [
  '#PanoramasSantiago',
  '#QueHacerEnSantiago',
  '#Panoramas',
  '#Chile',
];

/**
 * The account posting, when the environment does not name one. Also what a
 * story card signs itself with.
 */
export const DEFAULT_HANDLE = '@dondego_santiago';

/**
 * The handle the caption and the cards print.
 *
 * The account is named once, in `INSTAGRAM_USERNAME`, and the artwork has to
 * agree with the session check that reads the same variable: a card posted by
 * @dondego_santiago that signs itself "@dondego" points readers at an account
 * that is not this one. Read here rather than taken from the session because
 * `--render-only` renders without ever loading one.
 */
export function accountHandle(env: Record<string, string | undefined> = process.env): string {
  const name = env.INSTAGRAM_USERNAME?.trim().replace(/^@/, '');
  return name ? `@${name}` : DEFAULT_HANDLE;
}

export type InstagramPostOptions = {
  /** Set for the weekend bucket, which gets its own banner line. */
  isThisWeekend?: boolean;
  limit?: number;
  handle?: string;
};

/**
 * A URL for reading rather than clicking: no scheme, no `www.`, and a path cut
 * short of the point where it stops being recognisable.
 */
export function displayUrl(url: string, limit = 48): string {
  let bare = url.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  bare = bare.replace(/[/?#]+$/, '');
  if (bare.length <= limit) return bare;

  const slash = bare.indexOf('/');
  const host = slash === -1 ? bare : bare.slice(0, slash);
  // Keeping the host whole matters more than keeping any of the path: the host
  // is what tells a reader the link is the ticketing site they expect.
  if (host.length >= limit - 1) return `${host}/…`;
  return `${bare.slice(0, limit - 1).replace(/[/-]+$/, '')}…`;
}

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
 * The caption. Same shape as the channel post so the two read as one voice,
 * minus the markup Instagram would print literally.
 */
export function buildInstagramCaption(
  event: PosterEvent,
  options: InstagramPostOptions = {}
): string {
  const limit = options.limit ?? CAPTION_LIMIT;
  const handle = options.handle ?? DEFAULT_HANDLE;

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

  // Nothing in a caption is clickable, so the bio pointer is the instruction
  // and the bare URL is there for whoever would rather type it out.
  const tail = [
    `👉 ${ticketLabel(event)}: link en la bio (${handle})`,
    `🔗 ${displayUrl(event.ticketUrl)}`,
    '',
    instagramHashtags(event, options).join(' '),
  ].join('\n');

  const fixed = [head.join('\n'), facts.join('\n'), tail].filter(Boolean);
  // Two extra newlines join the description into the body.
  const room = Math.min(DESCRIPTION_MAX, limit - fixed.join('\n\n').length - 2);

  const description = cleanDescription(event.description);
  const blurb = room >= DESCRIPTION_MIN && description ? truncate(description, room) : '';

  return (blurb ? [fixed[0], fixed[1], blurb, fixed[2]] : fixed).filter(Boolean).join('\n\n');
}

/** Title length past which a story card's headline stops fitting its box. */
const STORY_TITLE_LIMIT = 84;

/**
 * The story is an image, not text: these are the lines burned into it. Kept
 * as data rather than markup so the layout and the wording can be tested apart.
 */
export type StoryCard = {
  banner: string | null;
  title: string;
  place: string | null;
  when: string | null;
  price: string | null;
  callToAction: string;
  handle: string;
  imageUrl: string | null;
};

export function buildStoryCard(event: PosterEvent, options: InstagramPostOptions = {}): StoryCard {
  return {
    banner: options.isThisWeekend ? 'ESTE FIN DE SEMANA' : null,
    title: truncate(cleanDescription(event.title), STORY_TITLE_LIMIT),
    place: formatPlace(event),
    when: formatWhen(event.startsAt, event.source),
    price: priceLine(event),
    // No URL here on purpose: a story is looked at for five seconds and its
    // text cannot be clicked, tapped or copied. The bio link is the one thing
    // a viewer can actually act on.
    callToAction: `${ticketLabel(event)} · link en la bio`,
    handle: options.handle ?? DEFAULT_HANDLE,
    imageUrl: event.imageUrl,
  };
}
