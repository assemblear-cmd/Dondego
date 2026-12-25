import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  INDEXNOW_ENDPOINT,
  INDEXNOW_URL_LIMIT,
  indexNowKey,
  indexNowUrls,
  submitToIndexNow,
} from '@/lib/indexnow';
import { GET as keyFile } from '@/app/indexnow-key.txt/route';

// IndexNow is how the nightly catalogue pass tells Bing and the engines that
// share its endpoint which pages are new. Two things have to hold: nothing is
// ever sent from a site that has no key (or is a laptop), and a failure on
// their side never becomes a failure of the pass.

const KEY = 'test-key-0123456789abcdef';
const ENV = ['INDEXNOW_KEY', 'NEXT_PUBLIC_SITE_URL', 'APP_URL'] as const;

let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
  process.env.INDEXNOW_KEY = KEY;
  process.env.NEXT_PUBLIC_SITE_URL = 'https://dondego.cl';
});

afterEach(() => {
  for (const name of ENV) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
});

function answering(status: number) {
  return vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status }));
}

describe('indexNowKey', () => {
  it('is the configured key', () => {
    expect(indexNowKey()).toBe(KEY);
  });

  it('is nothing when unset or empty', () => {
    delete process.env.INDEXNOW_KEY;
    expect(indexNowKey()).toBeNull();
    process.env.INDEXNOW_KEY = '   ';
    expect(indexNowKey()).toBeNull();
  });

  it('refuses a key the protocol would reject', () => {
    process.env.INDEXNOW_KEY = 'short';
    expect(indexNowKey()).toBeNull();
    process.env.INDEXNOW_KEY = 'has spaces and/slashes';
    expect(indexNowKey()).toBeNull();
  });
});

describe('the key file', () => {
  it('serves the key and nothing else', async () => {
    const res = keyFile();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/plain');
    expect(await res.text()).toBe(KEY);
  });

  it('does not exist on a site without a key', () => {
    delete process.env.INDEXNOW_KEY;
    expect(keyFile().status).toBe(404);
  });
});

describe('indexNowUrls', () => {
  it('names the new listings by the address their page is served at', () => {
    const urls = indexNowUrls({
      shows: [{ id: 'abc123', title: 'La Traviata' }],
      events: [{ id: 'evt1' }],
    });
    expect(urls).toContain('https://dondego.cl/shows/la-traviata-abc123');
    expect(urls).toContain('https://dondego.cl/events/evt1');
  });

  it('names the pages a catalogue pass rewrites even when nothing is new', () => {
    const urls = indexNowUrls({ shows: [], events: [] });
    for (const path of ['/', '/calendario', '/fin-de-semana', '/hoy', '/gratis', '/conciertos', '/lugares', '/artistas']) {
      expect(urls).toContain(`https://dondego.cl${path}`);
    }
  });

  it('names no address twice', () => {
    const urls = indexNowUrls({
      shows: [
        { id: 'abc123', title: 'La Traviata' },
        { id: 'abc123', title: 'La Traviata' },
      ],
      events: [],
    });
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('stays under the protocol limit', () => {
    const shows = Array.from({ length: INDEXNOW_URL_LIMIT + 50 }, (_, i) => ({
      id: `id${i}`,
      title: `Show ${i}`,
    }));
    expect(indexNowUrls({ shows, events: [] })).toHaveLength(INDEXNOW_URL_LIMIT);
  });
});

describe('submitToIndexNow', () => {
  const urls = ['https://dondego.cl/hoy', 'https://dondego.cl/shows/la-traviata-abc123'];

  it('posts the addresses with the key and where the key is served', async () => {
    const fetchImpl = answering(200);
    const result = await submitToIndexNow(urls, fetchImpl as unknown as typeof fetch);

    expect(result).toEqual({ status: 'sent', urls: 2, http: 200 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [endpoint, init] = fetchImpl.mock.calls[0];
    expect(endpoint).toBe(INDEXNOW_ENDPOINT);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({
      host: 'dondego.cl',
      key: KEY,
      keyLocation: 'https://dondego.cl/indexnow-key.txt',
      urlList: urls,
    });
  });

  it('counts "accepted, key still to be checked" as sent', async () => {
    const fetchImpl = answering(202) as unknown as typeof fetch;
    expect(await submitToIndexNow(urls, fetchImpl)).toMatchObject({ status: 'sent', http: 202 });
  });

  it('sends nothing without a key', async () => {
    delete process.env.INDEXNOW_KEY;
    const fetchImpl = answering(200);
    expect(await submitToIndexNow(urls, fetchImpl as unknown as typeof fetch)).toMatchObject({
      status: 'skipped',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('sends nothing when there is nothing to name', async () => {
    const fetchImpl = answering(200);
    expect(await submitToIndexNow([], fetchImpl as unknown as typeof fetch)).toMatchObject({
      status: 'skipped',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('sends nothing from a development machine', async () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'http://127.0.0.1:3000';
    const fetchImpl = answering(200);
    expect(await submitToIndexNow(urls, fetchImpl as unknown as typeof fetch)).toMatchObject({
      status: 'skipped',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('reports a refusal instead of raising it', async () => {
    // 403 is what the endpoint answers when the key file does not match.
    const fetchImpl = answering(403) as unknown as typeof fetch;
    expect(await submitToIndexNow(urls, fetchImpl)).toEqual({
      status: 'failed',
      urls: 2,
      error: 'IndexNow answered 403',
    });
  });

  it('reports a network failure instead of raising it', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('connect ETIMEDOUT');
    }) as unknown as typeof fetch;
    expect(await submitToIndexNow(urls, fetchImpl)).toEqual({
      status: 'failed',
      urls: 2,
      error: 'connect ETIMEDOUT',
    });
  });
});
