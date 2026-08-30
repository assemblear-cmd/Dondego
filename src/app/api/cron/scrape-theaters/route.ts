import { NextRequest, NextResponse } from 'next/server';
import { runScrape } from '@/lib/scrapers';
import { raiseScrapeAlert } from '@/lib/scrapeAlert';
import { isCronAuthorized } from '@/lib/cron-auth';
import { revalidateListings } from '@/lib/data/cache';

// Daily Vercel Cron target. Protected by CRON_SECRET: Vercel Cron sends
// `Authorization: Bearer ${CRON_SECRET}`. A `?secret=` query param is accepted
// only outside production for manual triggering during development.
export const dynamic = 'force-dynamic';
// A full pass currently processes roughly 200 sources and takes about three
// minutes. Keep enough headroom for slower upstream sites while staying within
// the Vercel Hobby limit when Fluid Compute is enabled.
export const maxDuration = 300;
// Held back from `maxDuration` for the work that follows the pass. The measured
// full pass is ~263 s, so this is the margin that decides whether a slow day
// ends in a short report or in no report at all.
const SCRAPE_WRAP_UP_SECONDS = 40;

export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startedAt = new Date().toISOString();
  // Leave the tail of the budget to finish up: revalidating the listings,
  // reading source health and serializing the report all happen after the pass,
  // and a run killed at the ceiling reports nothing at all.
  const results = await runScrape({
    deadline: new Date(Date.now() + (maxDuration - SCRAPE_WRAP_UP_SECONDS) * 1000),
  });
  // The listings are cached for everyone (see lib/data/cache.ts), so a scrape
  // that just rewrote the catalogue publishes it now instead of leaving the
  // site on yesterday's rows until the window expires.
  revalidateListings();
  // Health is reported from the database rather than from `results` alone, so
  // a source that returns 200 with an empty page is caught too.
  const alert = await raiseScrapeAlert();
  const totals = results.reduce(
    (acc, r) => ({
      theaters: acc.theaters + 1,
      found: acc.found + r.found,
      upserted: acc.upserted + r.upserted,
      created: acc.created + r.created,
      skippedLinkless: acc.skippedLinkless + r.skippedLinkless,
      // Shows retired because their source stopped listing them. A sudden jump
      // here is worth a look: it means a venue's calendar emptied out.
      delisted: acc.delisted + r.delisted,
      failed: acc.failed + (r.ok ? 0 : 1),
      // Prices as checked against each source's own wording. A non-zero
      // `priceCorrected` or `priceRejected` on the daily run means a scraper
      // has started misreading prices; the offending rows are in `results`.
      priceOk: acc.priceOk + r.prices.ok,
      priceCorrected: acc.priceCorrected + r.prices.corrected,
      priceRejected: acc.priceRejected + r.prices.rejected,
      priceUnverified: acc.priceUnverified + r.prices.unverified,
    }),
    {
      theaters: 0,
      found: 0,
      upserted: 0,
      created: 0,
      skippedLinkless: 0,
      delisted: 0,
      failed: 0,
      priceOk: 0,
      priceCorrected: 0,
      priceRejected: 0,
      priceUnverified: 0,
    }
  );

  return NextResponse.json({
    startedAt,
    finishedAt: new Date().toISOString(),
    totals,
    alert,
    results,
  });
}
