import { siteUrl } from '@/lib/seo';

// The way from Instagram to an event.
//
// Instagram makes no link in a caption clickable, and its API offers no link
// sticker for a story. What it does give is one link in the profile. So that
// link leads to /ig, which lists what the account has posted, and every caption
// also carries the event's own short address for whoever would rather type it.
// Both open the event at its seller; the site only passes the reader on.
//
// Kept free of Prisma: the caption is built from here as well as the pages.

/** The page the profile's link opens. */
export const INSTAGRAM_PATH = '/ig';

/**
 * How a visit by a short address is counted when it ends on this site. The
 * profile's link carries the same tags with `utm_campaign=bio`; see
 * docs/instagram-poster.md.
 */
export const CAPTION_CAMPAIGN = 'utm_source=instagram&utm_medium=social&utm_campaign=post';

/**
 * Long enough that two events do not share one, short enough to type. The end
 * of an id is its random part; the beginning is a clock, and nearly the same
 * for everything one scrape brought in.
 */
const CODE_LENGTH = 6;
const CODE_RE = /^[a-z0-9]{6}$/;

/** The event's short code: the last characters of its id. */
export function postCode(id: string): string {
  return id.slice(-CODE_LENGTH).toLowerCase();
}

/** The code in an address as someone typed it, or null when it is not one. */
export function readPostCode(segment: string): string | null {
  const code = segment.toLowerCase();
  return CODE_RE.test(code) ? code : null;
}

/** "dondego.cl/ig/7kdo0w": the address as a caption prints it. */
export function postAddress(id: string): string {
  return `${siteUrl().replace(/^https?:\/\//, '')}${INSTAGRAM_PATH}/${postCode(id)}`;
}
