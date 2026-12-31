import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  SITEMAP_CALENDAR_DAYS,
  SITEMAP_SECTIONS,
  STATIC_ROUTES,
  buildSitemap,
  siteUrl,
  sitemapIndexXml,
  sitemapSectionFromFile,
  sitemapSectionPath,
  sitemapSections,
  sitemapXml,
} from '@/lib/seo';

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

  it('lists the New Year page only while there is a New Year ahead', () => {
    const page = `${SITE}/ano-nuevo`;
    expect(urls).not.toContain(page);
    const december = buildSitemap({ now: new Date('2026-12-20T15:00:00.000Z'), events: [] });
    expect(december.map((e) => e.url)).toContain(page);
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

describe('sitemap sections', () => {
  const original = process.env.NEXT_PUBLIC_SITE_URL;
  const options = {
    now: NOW,
    events: [{ id: 'evt-1', lastModified: null }],
    shows: [{ id: 'abc', title: 'Rock & Roll <en vivo>', lastModified: NOW }],
  };

  beforeEach(() => {
    process.env.NEXT_PUBLIC_SITE_URL = SITE;
  });

  afterEach(() => restore('NEXT_PUBLIC_SITE_URL', original));

  it('files every address under exactly one section', () => {
    const sections = sitemapSections(options);
    expect(sections.events.map((e) => e.url)).toEqual([`${SITE}/events/evt-1`]);
    expect(sections.shows.map((e) => e.url)).toEqual([`${SITE}/shows/rock-roll-en-vivo-abc`]);
    expect(sections.pages.map((e) => e.url)).toContain(`${SITE}/hoy`);
    expect(sections.pages.some((e) => /\/(events|shows)\//.test(e.url))).toBe(false);

    const whole = buildSitemap(options).map((e) => e.url);
    const parts = SITEMAP_SECTIONS.flatMap((s) => sections[s].map((e) => e.url));
    expect(parts).toEqual(whole);
    expect(new Set(whole).size).toBe(whole.length);
  });

  it('reads a section back from its file name and nothing else', () => {
    for (const section of SITEMAP_SECTIONS) {
      expect(sitemapSectionFromFile(sitemapSectionPath(section).split('/').pop()!)).toBe(section);
    }
    expect(sitemapSectionFromFile('shows')).toBeNull();
    expect(sitemapSectionFromFile('nada.xml')).toBeNull();
    expect(sitemapSectionFromFile('.xml')).toBeNull();
  });

  it('indexes each section by its absolute address', () => {
    const xml = sitemapIndexXml(NOW);
    expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    for (const section of SITEMAP_SECTIONS) {
      expect(xml).toContain(`<loc>${SITE}/sitemaps/${section}.xml</loc>`);
    }
    expect(xml.trimEnd().endsWith('</sitemapindex>')).toBe(true);
  });

  it('writes a section as escaped XML', () => {
    const xml = sitemapXml([
      { url: `${SITE}/events?a=1&b=<2>`, lastModified: NOW, changeFrequency: 'daily', priority: 0.8 },
      { url: `${SITE}/bare` },
    ]);
    expect(xml).toContain(`<loc>${SITE}/events?a=1&amp;b=&lt;2&gt;</loc>`);
    expect(xml).toContain('<lastmod>2026-08-01T15:00:00.000Z</lastmod>');
    expect(xml).toContain('<changefreq>daily</changefreq><priority>0.8</priority>');
    expect(xml).toContain(`<url><loc>${SITE}/bare</loc></url>`);
  });
});
