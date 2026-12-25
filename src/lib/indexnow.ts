import { sitemapLandingPaths } from '@/lib/landings';
import { STATIC_ROUTES, absoluteUrl, siteUrl } from '@/lib/seo';
import { showDetailHref } from '@/lib/show-slug';

// IndexNow: telling search engines a page exists instead of waiting for them
// to find it.
//
// Bing, Yandex, Seznam and Naver share one endpoint — a list of addresses
// posted to it is passed to all of them — and crawl what it names within
// minutes rather than on their own schedule. Google does not take part; it
// keeps reading the sitemap. For a catalogue that gains a few dozen listings
// every night and loses them when the date passes, the gap between "published"
// and "findable" is most of a listing's useful life.
//
// The protocol proves the sender owns the site by a key: the same string is
// sent with the list and served by the site as a text file. It is not a
// secret in the usual sense — anyone can read the file — but it is the site's
// own, so it comes from the environment like every other credential here, and
// with none set nothing is sent and the file is a 404.
//
// Kept free of Prisma so the address list and the request can be tested
// without a database; the rows are the caller's to read.

export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';

/** Where the site serves its key. Named in every submission as `keyLocation`. */
export const INDEXNOW_KEY_PATH = '/indexnow-key.txt';

/** The protocol's ceiling on one request. */
export const INDEXNOW_URL_LIMIT = 10000;

/**
 * How far back "new" reaches. The catalogue pass is nightly, but a scheduled
 * run can be skipped; two days means the next one still announces what the
 * missed one found. Naming a page twice costs nothing.
 */
export const INDEXNOW_WINDOW_HOURS = 48;

const REQUEST_TIMEOUT_MS = 10_000;

/** The key when one is configured and well-formed, otherwise null. */
export function indexNowKey(): string | null {
  const key = process.env.INDEXNOW_KEY?.trim() ?? '';
  return /^[A-Za-z0-9-]{8,128}$/.test(key) ? key : null;
}

export type IndexNowRows = {
  /** Scraped listings first seen inside the window. */
  shows: { id: string; title?: string | null }[];
  /** Organizers' own events published inside the window. */
  events: { id: string }[];
};

/**
 * Every address worth announcing after a catalogue pass: the new listings,
 * and the pages whose content is the listings — the homepage, the calendar,
 * each landing — which the pass has just rewritten. The single days of the
 * calendar are left to the sitemap: thirty-one more addresses every night
 * would mostly name pages on which nothing changed.
 */
export function indexNowUrls({ shows, events }: IndexNowRows): string[] {
  const paths = [
    ...STATIC_ROUTES.map((route) => route.path),
    ...sitemapLandingPaths(),
    '/lugares',
    '/artistas',
    ...events.map((event) => `/events/${event.id}`),
    ...shows.map((show) => showDetailHref(show)),
  ];
  return [...new Set(paths)].slice(0, INDEXNOW_URL_LIMIT).map(absoluteUrl);
}

export type IndexNowResult =
  | { status: 'skipped'; reason: string }
  | { status: 'sent'; urls: number; http: number }
  | { status: 'failed'; urls: number; error: string };

function isLocalHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname.endsWith('.localhost')
  );
}

/**
 * Posts the addresses. Never throws: this rides along with publishing the
 * catalogue, and a search engine's endpoint being down must not turn a
 * finished pass into a failed one. The outcome is returned to be reported.
 */
export async function submitToIndexNow(
  urls: readonly string[],
  fetchImpl: typeof fetch = fetch
): Promise<IndexNowResult> {
  const key = indexNowKey();
  if (!key) return { status: 'skipped', reason: 'INDEXNOW_KEY is not set' };
  if (urls.length === 0) return { status: 'skipped', reason: 'nothing to announce' };

  const site = new URL(siteUrl());
  // A development machine has no pages a search engine can reach.
  if (isLocalHost(site.hostname)) {
    return { status: 'skipped', reason: 'the site address is local' };
  }

  try {
    const res = await fetchImpl(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: site.host,
        key,
        keyLocation: absoluteUrl(INDEXNOW_KEY_PATH),
        urlList: urls,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    // 200 is accepted; 202 is accepted with the key still to be checked.
    if (res.ok) return { status: 'sent', urls: urls.length, http: res.status };
    return { status: 'failed', urls: urls.length, error: `IndexNow answered ${res.status}` };
  } catch (error) {
    return {
      status: 'failed',
      urls: urls.length,
      error: error instanceof Error ? error.message : 'request failed',
    };
  }
}
