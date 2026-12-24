import { z } from '@/lib/zod';

export const EVENT_COVER_UPLOAD_PREFIX = '/uploads/events/';

/** Largest poster the upload route accepts. The public bucket enforces it too. */
export const MAX_EVENT_COVER_BYTES = 5 * 1024 * 1024;

/** Poster types the upload route accepts, with the extension each is saved under. */
export const EVENT_COVER_MIME_EXTENSIONS: Record<string, string> = {
  'image/gif': '.gif',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const LOCAL_EVENT_COVER_RE = /^\/uploads\/events\/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp|gif)$/i;

function isHttpImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isEventCoverPath(value: string): boolean {
  return LOCAL_EVENT_COVER_RE.test(value);
}

// ---- Covers that come from someone else's markup ---------------------------
//
// A scraped listing's cover is whatever the source printed, and sources print
// relative paths, empty strings and their own house graphics. A relative path
// resolves against *our* origin once it reaches an <img>, so the browser asks
// dondego.cl for a file only the source has, gets the 404 page back, and draws
// a broken image where the poster should be. That is what Meetup's listings
// did: each carries `/images/fallbacks/redesign/group-cover-5-square.webp`.

// A source's stock "no artwork" graphic is not a poster — it says nothing about
// the event, and it is the source's branding rather than ours. Dropping it
// hands the tile to CoverPlaceholder, which at least carries the category. The
// path below is Meetup's; add to it as other sources turn up doing the same.
const STOCK_POSTER_RE = /\/images\/fallbacks\//i;

/**
 * The cover when a browser can load it as it stands — an absolute http(s)
 * image, or one of our own uploads — and null when it cannot. The read-side
 * guard: rows stored before a source's quirk was known must not reach an
 * `<img>`, where they would draw as a broken image rather than as the
 * placeholder a coverless listing gets.
 */
export function renderableCoverImage(value: string | null | undefined): string | null {
  const url = value?.trim();
  if (!url) return null;
  return isHttpImageUrl(url) || isEventCoverPath(url) ? url : null;
}

/**
 * The cover to store for a scraped listing, resolved against the page it was
 * read from so a source that publishes relative image paths still yields a
 * working poster. Null when there is nothing worth storing.
 */
export function scrapedCoverImage(
  value: string | null | undefined,
  pageUrl: string
): string | null {
  const raw = value?.trim();
  if (!raw || STOCK_POSTER_RE.test(raw)) return null;
  try {
    const resolved = new URL(raw, pageUrl).toString();
    return isHttpImageUrl(resolved) ? resolved : null;
  } catch {
    // A relative path with no absolute page to resolve it against, or markup
    // that was never a URL at all.
    return null;
  }
}

export const coverImageSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === '' || isHttpImageUrl(value) || isEventCoverPath(value),
    'Enter a valid image URL or upload a poster image.'
  )
  .optional();
