// One place for how this crawler talks to the sources it reads: who it says it
// is, how long it waits, and how many pages it pulls at once. Every adapter
// used to repeat the same fetch options; a hung host must never stall a whole
// scan, so the timeout is not optional.

export const SCRAPER_USER_AGENT =
  'AfishaBot/1.0 (+https://expresscarwash.cl; theater repertoire aggregator)';

const DEFAULT_TIMEOUT_MS = 15000;

export interface FetchOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
}

async function get(url: string, options: FetchOptions = {}): Promise<Response> {
  const res = await fetch(url, {
    headers: { 'user-agent': SCRAPER_USER_AGENT, ...(options.headers ?? {}) },
    cache: 'no-store',
    signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res;
}

/** Page body as text. Throws on a non-2xx status or a timeout. */
export async function fetchText(url: string, options: FetchOptions = {}): Promise<string> {
  return (await get(url, options)).text();
}

/** Parsed JSON body. Throws on a non-2xx status, a timeout, or invalid JSON. */
export async function fetchJson<T>(url: string, options: FetchOptions = {}): Promise<T> {
  const res = await get(url, {
    ...options,
    headers: { accept: 'application/json', ...(options.headers ?? {}) },
  });
  return (await res.json()) as T;
}

/**
 * The status a page answers with, or null when the request never got an answer
 * at all (DNS failure, refused connection, timeout).
 *
 * Unlike the fetchers above this never throws: the caller is asking *whether*
 * the page is still there, so a 404 is an answer rather than a failure. Used by
 * the retirement check in lib/scrapers/staleShows.ts, which has to tell "this
 * event is gone" apart from "we could not reach the host".
 */
export async function probeStatus(url: string, options: FetchOptions = {}): Promise<number | null> {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': SCRAPER_USER_AGENT, ...(options.headers ?? {}) },
      redirect: 'follow',
      cache: 'no-store',
      signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    // The body is never read; releasing it keeps the connection from being held
    // open until the socket times out.
    await res.body?.cancel();
    return res.status;
  } catch {
    return null;
  }
}

/** Runs `fn` over every item, never more than `limit` at a time. */
export async function mapLimit<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>
): Promise<void> {
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
