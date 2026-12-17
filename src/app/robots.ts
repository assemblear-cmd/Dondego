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
      disallow: [
        '/admin/',
        '/organizer/',
        '/dashboard/',
        '/account/',
        '/orders/',
        '/checkout/',
        '/api/',
        // A day's category filter is a view of that day, not another page: its
        // canonical is the day itself. Crawling every day times every category
        // indexes nothing new and is paid for in compute.
        '/calendario/*?',
      ],
    },
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
