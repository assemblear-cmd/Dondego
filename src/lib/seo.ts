import type { Metadata, MetadataRoute } from 'next';
import { defaultLocale, locales, type Locale } from '@/i18n/config';
import { landingPath, sitemapLandingPaths } from '@/lib/landings';
import { isNewYearSeason, NEW_YEAR_PATH } from '@/lib/new-year';
import { artistPath } from '@/lib/artists';
import { placePath } from '@/lib/places';
import { showDetailHref } from '@/lib/show-slug';
import { addDaysToKey, santiagoDateKey } from '@/lib/weekend';

// Canonical site URL and the sitemap contents. Kept out of app/sitemap.ts so
// the URL set can be unit-tested without a database.

const FALLBACK_SITE_URL = 'https://dondego.cl';

/** Absolute origin of the deployed site, without a trailing slash. */
export function siteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL || process.env.APP_URL || FALLBACK_SITE_URL;
  const withScheme = /^https?:\/\//.test(configured) ? configured : `https://${configured}`;
  return withScheme.replace(/\/+$/, '');
}

export function absoluteUrl(path: string): string {
  return `${siteUrl()}${path.startsWith('/') ? path : `/${path}`}`;
}

/** The same page in another language: `/hoy` is `/en/hoy` in English. */
export function localePath(path: string, locale: Locale): string {
  if (locale === defaultLocale) return path;
  return path === '/' ? `/${locale}` : `/${locale}${path}`;
}

/**
 * What a page tells a search engine about its own address and its twins.
 *
 * Spanish is the site as it has always been addressed; every other language
 * is the same path under its code. A page names itself as canonical in the
 * language it was rendered in, and lists every edition — itself included, as
 * hreflang requires — so the English one is indexed as a translation rather
 * than discarded as a copy. `x-default` is where a reader of neither language
 * is sent: the Spanish page, since the events are in Santiago either way.
 */
export function localeAlternates(
  path: string,
  locale: Locale
): { canonical: string; languages: Record<string, string> } {
  return {
    canonical: localePath(path, locale),
    languages: {
      ...Object.fromEntries(locales.map((code) => [code, localePath(path, code)])),
      'x-default': path,
    },
  };
}

/**
 * What a listing says about its own address when a request may have narrowed
 * it: `/calendario`, or `/calendario?category=tecnologia`.
 *
 * Whole, it is a page — its own canonical, with its twin in the other
 * language. Narrowed, it is a view of that page, and it is kept out of the
 * index outright. Naming the whole listing as the view's canonical was not
 * enough: a canonical is a request, and a search engine turns it down when the
 * two addresses do not show the same thing. One category of the calendar is
 * not the calendar, so the filter was indexed under the calendar's title and
 * Google handed readers "the events calendar" at an address that showed the
 * technology events and nothing else.
 *
 * The two never go out together. A view that named another page as its
 * canonical and asked to be dropped would be saying "I am that page" and
 * "forget me" at once, and which half wins would be the crawler's choice
 * again. `follow` stays on: the events a view lists are pages worth reaching.
 *
 * These addresses must stay crawlable for any of this to be read — see the
 * note in app/robots.ts.
 */
export function listingIndexing(
  path: string,
  locale: Locale,
  { filtered }: { filtered: boolean }
): Pick<Metadata, 'alternates' | 'robots'> {
  if (filtered) return { robots: { index: false, follow: true } };
  return { alternates: localeAlternates(path, locale) };
}

/**
 * Public, indexable routes. Everything behind a login — /admin, /organizer,
 * /dashboard, /account, /orders, /checkout and the ticket-buying steps — is
 * deliberately absent here and disallowed in robots.txt.
 */
export const STATIC_ROUTES: { path: string; changeFrequency: 'daily' | 'weekly'; priority: number }[] = [
  { path: '/', changeFrequency: 'daily', priority: 1 },
  { path: '/events', changeFrequency: 'daily', priority: 0.9 },
  { path: '/calendario', changeFrequency: 'daily', priority: 0.9 },
  { path: '/fin-de-semana', changeFrequency: 'daily', priority: 0.8 },
  { path: '/teatros', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/lectures', changeFrequency: 'weekly', priority: 0.5 },
];

/** Day pages worth indexing — the same window the calendar itself lists. */
export const SITEMAP_CALENDAR_DAYS = 31;

/** Hard cap on event URLs, well under the 50.000-per-sitemap limit. */
export const SITEMAP_EVENT_LIMIT = 5000;

export type SitemapEvent = {
  id: string;
  /** Scraped listings only: the words their address is built from. */
  title?: string | null;
  /** Best available freshness signal; Event has no updatedAt column. */
  lastModified?: Date | null;
};

export type SitemapOptions = {
  now: Date;
  events: SitemapEvent[];
  /** Scraped listings, each with its own page at /shows/<title>-<id>. */
  shows?: SitemapEvent[];
  /** Venues with something coming up, each with a page at /lugares/<slug>. */
  places?: { slug: string }[];
  /** Artists with a date coming up, each with a page at /artistas/<slug>. */
  artists?: { slug: string }[];
  /** Comunas with something coming up, each with a landing at /<slug>. */
  comunas?: string[];
  calendarDays?: number;
};

/**
 * The sitemap is served in parts, one per kind of page, behind an index at
 * /sitemap.xml. Search Console reports coverage per file, so a fault in how
 * listings are indexed shows up as that file's numbers instead of being
 * averaged into the whole site's.
 */
export const SITEMAP_SECTIONS = ['pages', 'events', 'shows', 'places', 'artists'] as const;
export type SitemapSection = (typeof SITEMAP_SECTIONS)[number];

export function sitemapSections(
  options: SitemapOptions
): Record<SitemapSection, MetadataRoute.Sitemap> {
  const { now, events, shows = [], places = [], artists = [], comunas = [] } = options;
  const calendarDays = options.calendarDays ?? SITEMAP_CALENDAR_DAYS;

  const staticEntries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: absoluteUrl(route.path),
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  // Day pages exist for every date, but only the ones the calendar covers hold
  // content worth crawling.
  const todayKey = santiagoDateKey(now);
  const dayEntries: MetadataRoute.Sitemap = Array.from({ length: calendarDays }, (_, i) => ({
    url: absoluteUrl(`/calendario/${addDaysToKey(todayKey, i)}`),
    lastModified: now,
    changeFrequency: 'daily' as const,
    priority: i === 0 ? 0.8 : 0.6,
  }));

  const eventEntries: MetadataRoute.Sitemap = events.slice(0, SITEMAP_EVENT_LIMIT).map((event) => ({
    url: absoluteUrl(`/events/${event.id}`),
    lastModified: event.lastModified ?? now,
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }));

  // Aggregated listings have a page of their own now, so they are crawlable
  // the same way. Ranked slightly below native events: the text on them comes
  // from the source, not from us.
  const showEntries: MetadataRoute.Sitemap = shows.slice(0, SITEMAP_EVENT_LIMIT).map((show) => ({
    url: absoluteUrl(showDetailHref(show)),
    lastModified: show.lastModified ?? now,
    changeFrequency: 'weekly' as const,
    priority: 0.6,
  }));

  // The pages built for what people search: a moment, a price, a kind of
  // outing. Their listings change every day, and they are worth more to a
  // searcher than any single event page.
  // A comuna is listed only while it has something on: an empty one marks
  // itself noindex, and a sitemap should not send a crawler to a page that
  // then asks not to be indexed.
  const landingPaths = [
    ...sitemapLandingPaths(),
    // Only while there is a New Year's Eve ahead to fill it.
    ...(isNewYearSeason(now) ? [NEW_YEAR_PATH] : []),
    ...comunas.map((slug) => landingPath({ filter: slug })),
  ];
  const landingEntries: MetadataRoute.Sitemap = landingPaths.map((path) => ({
    url: absoluteUrl(path),
    lastModified: now,
    changeFrequency: 'daily' as const,
    priority: 0.8,
  }));

  return {
    pages: [...staticEntries, ...landingEntries, ...dayEntries],
    events: eventEntries,
    shows: showEntries,
    // A venue's cartelera changes with every scrape. The index of them leads
    // the part, so the part is never empty.
    places: ['/lugares', ...places.map((place) => placePath(place.slug))].map((path) => ({
      url: absoluteUrl(path),
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: 0.7,
    })),
    // An artist's page lists a tour as it is announced and loses dates as they
    // pass. Led by its index for the same reason as the places.
    artists: ['/artistas', ...artists.map((artist) => artistPath(artist.slug))].map((path) => ({
      url: absoluteUrl(path),
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: 0.7,
    })),
  };
}

/** Every indexable address as one list, in the order the sections are served. */
export function buildSitemap(options: SitemapOptions): MetadataRoute.Sitemap {
  const sections = sitemapSections(options);
  return SITEMAP_SECTIONS.flatMap((section) => sections[section]);
}

/** The address one section is served at: /sitemaps/shows.xml. */
export function sitemapSectionPath(section: SitemapSection): string {
  return `/sitemaps/${section}.xml`;
}

/** The section a /sitemaps/<file> request names, or null when it names none. */
export function sitemapSectionFromFile(file: string): SitemapSection | null {
  const name = file.endsWith('.xml') ? file.slice(0, -4) : '';
  return (SITEMAP_SECTIONS as readonly string[]).includes(name) ? (name as SitemapSection) : null;
}

function xmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function isoDate(value: string | Date | undefined): string | undefined {
  if (!value) return undefined;
  return value instanceof Date ? value.toISOString() : value;
}

/** One section as the XML a crawler reads. */
export function sitemapXml(entries: MetadataRoute.Sitemap): string {
  const urls = entries.map((entry) => {
    const lastModified = isoDate(entry.lastModified);
    return [
      '<url>',
      `<loc>${xmlText(entry.url)}</loc>`,
      lastModified ? `<lastmod>${lastModified}</lastmod>` : '',
      entry.changeFrequency ? `<changefreq>${entry.changeFrequency}</changefreq>` : '',
      entry.priority != null ? `<priority>${entry.priority}</priority>` : '',
      '</url>',
    ].join('');
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
  ].join('\n');
}

/** /sitemap.xml itself: nothing but the addresses of the sections. */
export function sitemapIndexXml(now: Date): string {
  const lastModified = now.toISOString();
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...SITEMAP_SECTIONS.map(
      (section) =>
        `<sitemap><loc>${xmlText(absoluteUrl(sitemapSectionPath(section)))}</loc><lastmod>${lastModified}</lastmod></sitemap>`
    ),
    '</sitemapindex>',
  ].join('\n');
}
