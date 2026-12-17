import type { MetadataRoute } from 'next';
import { prisma } from '@/lib/prisma';
import { cachedListing } from '@/lib/data/cache';
import { upcomingShowWhere } from '@/lib/data/showFilters';
import { SITEMAP_EVENT_LIMIT, buildSitemap } from '@/lib/seo';

// Served at /sitemap.xml — the URL to submit in Google Search Console.
// Generated per request instead of at build time so a newly published event is
// crawlable without a redeploy, and so the build never needs the database.
//
// The route stays dynamic for that reason; what is cached is the pair of
// queries behind it. Two reads of up to 5000 rows each, on a route crawlers
// hit to their own schedule, was the heaviest uncached thing left on the site.
// It carries the listings tag, so a scrape publishes into the sitemap at the
// same moment it publishes into the pages.
export const dynamic = 'force-dynamic';

// Only pages that actually render: the event route 404s on anything that is
// not PUBLISHED, and past events are unpublished by the cleanup cron.
async function loadSitemapRows(nowIso: string) {
  const now = new Date(nowIso);
  return Promise.all([
    prisma.event.findMany({
      where: { status: 'PUBLISHED', isPublished: true, startsAt: { gte: now } },
      select: { id: true, createdAt: true },
      orderBy: { startsAt: 'asc' },
      take: SITEMAP_EVENT_LIMIT,
    }),
    // Only listings whose page renders: the same rule the listings use, so a
    // crawler is never sent to a show the site has dropped.
    prisma.show.findMany({
      where: upcomingShowWhere(now),
      select: { id: true, title: true, updatedAt: true },
      orderBy: { startsAt: 'asc' },
      take: SITEMAP_EVENT_LIMIT,
    }),
  ]);
}

const cachedSitemapRows = cachedListing('sitemap-rows', loadSitemapRows);

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  // The cutoff is bucketed to the hour before it becomes part of the cache key.
  // Passed as a raw instant it would differ by milliseconds on every request,
  // and each crawl would miss a cache that nothing could ever reuse.
  const [events, shows] = await cachedSitemapRows(`${now.toISOString().slice(0, 13)}:00:00.000Z`);

  return buildSitemap({
    now,
    events: events.map((e) => ({ id: e.id, lastModified: e.createdAt })),
    shows: shows.map((s) => ({ id: s.id, title: s.title, lastModified: s.updatedAt })),
  });
}
