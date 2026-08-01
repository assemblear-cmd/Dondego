import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/seo';

// Served at /robots.txt. Everything public is crawlable; the signed-in areas
// and the checkout funnel are not — they hold no indexable content and would
// only burn crawl budget.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin/', '/organizer/', '/dashboard/', '/account/', '/orders/', '/checkout/', '/api/'],
    },
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
