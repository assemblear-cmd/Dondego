import { stripLocalePrefix } from '@/i18n/config';

// Addresses as Google Analytics reports them, turned into pages of this site.
//
// Analytics keeps what the browser sent. `/en/hoy` and `/hoy` are two rows, a
// referrer is a whole URL with its query string, and nothing stops a stranger
// from requesting `//elsewhere.example/x` and having that recorded as a "page".
// The admin report wants one row per page, so every address passes through
// here before it is counted or shown.

/** What Analytics writes when a hit carried no such value. */
const NOT_SET = '(not set)';

/** A backslash or a control character anywhere in the path. */
function hasUnsafeCharacter(path: string): boolean {
  for (let i = 0; i < path.length; i += 1) {
    const code = path.charCodeAt(i);
    if (code < 0x20 || code === 0x5c || code === 0x7f) return true;
  }
  return false;
}

/**
 * One address per page: no query, no language prefix, no doubled or trailing
 * slash. Null for anything that is not a path of the site.
 *
 * The slashes matter beyond tidiness. The report renders a path as a link, and
 * `//elsewhere.example` or `/\elsewhere.example` as an href is another site —
 * so the first is collapsed into an ordinary path and the second is refused. A
 * browser reads a backslash in an http address as a slash and drops tabs and
 * newlines outright, which is why those are refused rather than cleaned.
 */
export function normalizePath(raw: string | undefined | null): string | null {
  if (!raw || raw === NOT_SET) return null;

  const path = raw.split(/[?#]/)[0].replace(/\/{2,}/g, '/');
  if (!path.startsWith('/') || hasUnsafeCharacter(path)) return null;

  const trimmed = path.length > 1 ? path.replace(/\/$/, '') : path;
  return stripLocalePrefix(trimmed);
}

function bareHost(host: string): string {
  return host.toLowerCase().replace(/^www\./, '');
}

/**
 * The page a view was reached from, when that page is this site — null when
 * the visitor came from somewhere else or the referrer is missing.
 *
 * `hostName` is the host the view itself was recorded on, which is what makes
 * "this site" mean something without configuration: the www address and the
 * bare one are the same site, a search engine is not.
 */
export function internalReferrerPath(
  referrer: string | undefined | null,
  hostName: string | undefined | null
): string | null {
  if (!referrer || !hostName) return null;

  let url: URL;
  try {
    url = new URL(referrer);
  } catch {
    return null;
  }

  if (bareHost(url.hostname) !== bareHost(hostName)) return null;
  return normalizePath(url.pathname);
}

// Sections where every address is its own page: one event, one day, one venue.
// Movement through the site only reads as a pattern once these are counted as
// a kind — "calendar to an event" rather than nine hundred separate rows of
// one view each.
const KINDS: Array<[prefix: string, label: string]> = [
  ['/shows/', '/shows/… (event pages)'],
  ['/events/', '/events/… (organizer events)'],
  ['/calendario/', '/calendario/… (calendar days)'],
  ['/lugares/', '/lugares/… (venues)'],
  ['/artistas/', '/artistas/… (artists)'],
  ['/organizations/', '/organizations/…'],
  ['/account/', '/account/…'],
  ['/organizer/', '/organizer/…'],
  ['/dashboard/', '/dashboard/…'],
];

/** The kind of page a path is, or the path itself when it stands alone. */
export function pageKind(path: string): string {
  for (const [prefix, label] of KINDS) {
    if (path.startsWith(prefix)) return label;
  }
  return path;
}

/** The admin console — the reader's own footprint, not a visitor's. */
export function isAdminPath(path: string): boolean {
  return path === '/admin' || path.startsWith('/admin/');
}
