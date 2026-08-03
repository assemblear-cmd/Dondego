import type { MetadataRoute } from 'next';
import { prisma } from '@/lib/prisma';
import { SITEMAP_EVENT_LIMIT, buildSitemap } from '@/lib/seo';

// Served at /sitemap.xml — the URL to submit in Google Search Console.
// Generated per request instead of at build time so a newly published event is
// crawlable without a redeploy, and so the build never needs the database.
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  // Only pages that actually render: the event route 404s on anything that is
  // not PUBLISHED, and past events are unpublished by the cleanup cron.
  const events = await prisma.event.findMany({
    where: { status: 'PUBLISHED', isPublished: true, startsAt: { gte: now } },
    select: { id: true, createdAt: true },
    orderBy: { startsAt: 'asc' },
    take: SITEMAP_EVENT_LIMIT,
  });

  return buildSitemap({
    now,
    events: events.map((e) => ({ id: e.id, lastModified: e.createdAt })),
  });
}
