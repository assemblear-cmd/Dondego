import { sitemapIndexXml } from '@/lib/seo';

// Served at /sitemap.xml — still the one URL to submit in Google Search
// Console. It is an index now: the addresses themselves are in the sections
// under /sitemaps/, one per kind of page (see SITEMAP_SECTIONS).
//
// Nothing here reads the database, so it is rebuilt hourly rather than per
// request; the only thing that changes is the date it carries.
export const revalidate = 3600;

export function GET() {
  return new Response(sitemapIndexXml(new Date()), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
