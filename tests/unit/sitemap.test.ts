import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SITEMAP_CALENDAR_DAYS, STATIC_ROUTES, buildSitemap, siteUrl } from '@/lib/seo';

const NOW = new Date('2026-08-01T15:00:00.000Z');
const SITE = 'https://dondego.cl';

function restore(key: string, value: string | undefined): void {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

describe('siteUrl', () => {
  const original = { site: process.env.NEXT_PUBLIC_SITE_URL, app: process.env.APP_URL };

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.APP_URL;
  });

  afterEach(() => {
    restore('NEXT_PUBLIC_SITE_URL', original.site);
    restore('APP_URL', original.app);
  });

  it('falls back to the production domain', () => {
    expect(siteUrl()).toBe('https://dondego.cl');
  });

  it('prefers NEXT_PUBLIC_SITE_URL and drops the trailing slash', () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://dondego.cl/';
    expect(siteUrl()).toBe('https://dondego.cl');
  });

  it('adds a scheme when the env var omits one', () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'staging.dondego.cl';
    expect(siteUrl()).toBe('https://staging.dondego.cl');
  });
});

describe('buildSitemap', () => {
  const events = [
    { id: 'evt-1', lastModified: new Date('2026-07-20T10:00:00.000Z') },
    { id: 'evt-2', lastModified: null },
  ];
  const original = process.env.NEXT_PUBLIC_SITE_URL;
  let entries: ReturnType<typeof buildSitemap>;
  let urls: string[];

  beforeEach(() => {
    process.env.NEXT_PUBLIC_SITE_URL = SITE;
    entries = buildSitemap({ now: NOW, events });
    urls = entries.map((e) => e.url);
  });

  afterEach(() => restore('NEXT_PUBLIC_SITE_URL', original));

  it('lists every public route', () => {
    for (const route of STATIC_ROUTES) {
      expect(urls).toContain(`${SITE}${route.path}`);
    }
  });

  it('never exposes a signed-in or checkout page', () => {
    for (const url of urls) {
      expect(url).not.toMatch(/\/(admin|organizer|dashboard|account|orders|checkout|login|register)/);
    }
  });

  it('covers the calendar window, starting today in Santiago', () => {
    const days = urls.filter((u) => u.includes('/calendario/'));
    expect(days).toHaveLength(SITEMAP_CALENDAR_DAYS);
    // 15:00 UTC is still 1 August in Santiago (UTC-4).
    expect(days[0]).toBe(`${SITE}/calendario/2026-08-01`);
    expect(days[days.length - 1]).toBe(`${SITE}/calendario/2026-08-31`);
  });

  it('lists published events with absolute URLs', () => {
    expect(urls).toContain(`${SITE}/events/evt-1`);
    expect(urls).toContain(`${SITE}/events/evt-2`);
  });

  it('dates each entry, falling back to now when the row has none', () => {
    const evt1 = entries.find((e) => e.url.endsWith('/events/evt-1'))!;
    const evt2 = entries.find((e) => e.url.endsWith('/events/evt-2'))!;
    expect(evt1.lastModified).toEqual(events[0].lastModified);
    expect(evt2.lastModified).toEqual(NOW);
  });

  it('emits no duplicate URLs', () => {
    expect(new Set(urls).size).toBe(urls.length);
  });
});
