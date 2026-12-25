import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/seo';

// Served at /robots.txt. Everything public is crawlable; the signed-in areas
// and the checkout funnel are not — they hold no indexable content and would
// only burn crawl budget.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      // A backlink index. It asked for as many pages in a day as all the search
      // engines and assistants together, and sends nobody.
      { userAgent: 'SERankingBacklinksBot', disallow: '/' },
      {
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
          //
          // The calendar's own filters (/calendario?category=…) are deliberately
          // not here, and neither are /fin-de-semana's or /events'. The header
          // links to them from every page, and an address that is linked but may
          // not be fetched can still be indexed — by its URL alone, with nothing
          // read from it. They answer with `noindex` instead (`listingIndexing`
          // in lib/seo.ts), and a crawler has to be let in to read that.
          '/calendario/*?',
        ],
      },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
