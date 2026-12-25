import { prisma } from '@/lib/prisma';
import { getArtists } from '@/lib/data/artists';
import { cachedListing } from '@/lib/data/cache';
import { getComunaCounts } from '@/lib/data/landingShows';
import { getPlaces } from '@/lib/data/places';
import { currentShowWhere } from '@/lib/data/showFilters';
import {
  SITEMAP_EVENT_LIMIT,
  sitemapSectionFromFile,
  sitemapSections,
  sitemapXml,
  type SitemapEvent,
  type SitemapSection,
} from '@/lib/seo';

// /sitemaps/pages.xml, /sitemaps/events.xml, /sitemaps/shows.xml and the rest — the parts
// the index at /sitemap.xml points to.
//
// Generated per request instead of at build time so a newly published event is
// crawlable without a redeploy, and so the build never needs the database.
// What is cached is the query behind each part: up to 5000 rows, on a route
// crawlers hit to their own schedule. It carries the listings tag, so a scrape
// publishes into the sitemap at the same moment it publishes into the pages.
export const dynamic = 'force-dynamic';

// Only pages that actually render: the event route 404s on anything that is
// not PUBLISHED, and past events are unpublished by the cleanup cron.
async function loadEventRows(nowIso: string): Promise<SitemapEvent[]> {
  const rows = await prisma.event.findMany({
    where: { status: 'PUBLISHED', isPublished: true, startsAt: { gte: new Date(nowIso) } },
    select: { id: true, createdAt: true },
    orderBy: { startsAt: 'asc' },
    take: SITEMAP_EVENT_LIMIT,
  });
  return rows.map((row) => ({ id: row.id, lastModified: row.createdAt }));
}

// Only listings whose page renders: the same rule the listings use, so a
// crawler is never sent to a show the site has dropped. A run stays in until it
// closes, not only until it opens.
async function loadShowRows(nowIso: string): Promise<SitemapEvent[]> {
  const rows = await prisma.show.findMany({
    where: currentShowWhere(new Date(nowIso)),
    select: { id: true, title: true, updatedAt: true },
    orderBy: { startsAt: 'asc' },
    take: SITEMAP_EVENT_LIMIT,
  });
  return rows.map((row) => ({ id: row.id, title: row.title, lastModified: row.updatedAt }));
}

const cachedEventRows = cachedListing('sitemap-event-rows', loadEventRows);
const cachedShowRows = cachedListing('sitemap-show-rows', loadShowRows);

async function sectionEntries(section: SitemapSection, now: Date) {
  // The cutoff is bucketed to the hour before it becomes part of the cache key.
  // Passed as a raw instant it would differ by milliseconds on every request,
  // and each crawl would miss a cache that nothing could ever reuse.
  const hour = `${now.toISOString().slice(0, 13)}:00:00.000Z`;
  // Each part reads only its own table.
  const events = section === 'events' ? await cachedEventRows(hour) : [];
  const shows = section === 'shows' ? await cachedShowRows(hour) : [];
  // The places are worked out from the listings rather than stored, by the
  // same cached read their own pages use.
  const places = section === 'places' ? await getPlaces() : [];
  const artists = section === 'artists' ? await getArtists() : [];
  // So are the comunas: only the ones with something on are worth a crawl.
  const comunas = section === 'pages' ? (await getComunaCounts()).map((comuna) => comuna.slug) : [];
  return sitemapSections({ now, events, shows, places, artists, comunas })[section];
}

export async function GET(_request: Request, props: { params: Promise<{ file: string }> }) {
  const params = await props.params;
  const section = sitemapSectionFromFile(params.file);
  if (!section) return new Response('Not found', { status: 404 });

  return new Response(sitemapXml(await sectionEntries(section, new Date())), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
