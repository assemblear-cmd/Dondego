import type { MetadataRoute } from 'next';
import { sitemapLandingPaths } from '@/lib/landings';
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

export function buildSitemap(options: {
  now: Date;
  events: SitemapEvent[];
  /** Scraped listings, each with its own page at /shows/<title>-<id>. */
  shows?: SitemapEvent[];
  calendarDays?: number;
}): MetadataRoute.Sitemap {
  const { now, events, shows = [] } = options;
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
  const landingEntries: MetadataRoute.Sitemap = sitemapLandingPaths().map((path) => ({
    url: absoluteUrl(path),
    lastModified: now,
    changeFrequency: 'daily' as const,
    priority: 0.8,
  }));

  return [...staticEntries, ...landingEntries, ...dayEntries, ...eventEntries, ...showEntries];
}
