import { runScrape } from '../src/lib/scrapers';

// Manual full scan of all active sources (bespoke adapters + generic JSON-LD
// fallback). Run with: npm run db:scrape

async function main() {
  const startedAt = Date.now();
  const results = await runScrape();

  const withShows = results.filter((r) => r.found > 0).sort((a, b) => b.found - a.found);
  const failed = results.filter((r) => !r.ok);

  for (const r of withShows) {
    const skipped = r.skippedLinkless > 0 ? `, ${r.skippedLinkless} skipped (no event link)` : '';
    const delisted = r.delisted > 0 ? `, ${r.delisted} delisted (gone from source)` : '';
    console.log(
      `  ${r.theater}: ${r.found} found, ${r.upserted} upserted, ${r.created} new${skipped}${delisted}`
    );
  }
  if (failed.length > 0) {
    console.log('Failures:');
    for (const r of failed) {
      console.log(`  ${r.theater}: ${r.error?.slice(0, 120)}`);
    }
  }

  // Prices the source's own wording contradicted. Printed in full: a scraper
  // that starts misreading prices is worth seeing every line of.
  const flagged = results.filter((r) => r.priceIssues.length > 0);
  if (flagged.length > 0) {
    console.log('Price checks:');
    for (const r of flagged) {
      for (const issue of r.priceIssues) {
        console.log(`  ${r.theater} · ${issue}`);
      }
    }
  }

  const totals = results.reduce(
    (acc, r) => ({
      found: acc.found + r.found,
      upserted: acc.upserted + r.upserted,
      created: acc.created + r.created,
      skipped: acc.skipped + r.skippedLinkless,
      delisted: acc.delisted + r.delisted,
      failed: acc.failed + (r.ok ? 0 : 1),
      priceOk: acc.priceOk + r.prices.ok,
      priceCorrected: acc.priceCorrected + r.prices.corrected,
      priceRejected: acc.priceRejected + r.prices.rejected,
      priceUnverified: acc.priceUnverified + r.prices.unverified,
    }),
    {
      found: 0,
      upserted: 0,
      created: 0,
      skipped: 0,
      delisted: 0,
      failed: 0,
      priceOk: 0,
      priceCorrected: 0,
      priceRejected: 0,
      priceUnverified: 0,
    }
  );
  console.log(
    `Scrape complete in ${Math.round((Date.now() - startedAt) / 1000)}s: ` +
      `${results.length} sources, ${totals.found} events found, ` +
      `${totals.upserted} upserted (${totals.created} new), ` +
      `${totals.skipped} skipped without an event link, ` +
      `${totals.delisted} delisted as gone from their source, ` +
      `${totals.failed} sources failed/empty-with-error.`
  );
  console.log(
    `Prices vs source: ${totals.priceOk} confirmed, ${totals.priceCorrected} corrected, ` +
      `${totals.priceRejected} dropped, ${totals.priceUnverified} with nothing to check against.`
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
