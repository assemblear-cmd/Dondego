import { NextRequest, NextResponse } from 'next/server';
import { z } from '@/lib/zod';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireAdmin } from '@/lib/authz';
import { runScrape, scrapeSource, type ScrapeResult } from '@/lib/scrapers';

// Scrape on demand from /admin/sources: the whole list ("Scan sources") or a
// single venue (the per-row "Scan" button). Same pass the daily cron makes, so
// it is idempotent — events already on the site are refreshed, missing ones are
// added.

export const dynamic = 'force-dynamic';
// A full pass over ~200 sources takes about three minutes; the same ceiling the
// cron route runs under. One source is far quicker but shares the setting.
export const maxDuration = 300;

const scanSchema = z.object({
  // Omitted: every active source. Present: just that one.
  slug: z.string().min(1).max(120).optional(),
});

function totalsOf(results: ScrapeResult[]) {
  return results.reduce(
    (acc, r) => ({
      sources: acc.sources + 1,
      found: acc.found + r.found,
      upserted: acc.upserted + r.upserted,
      created: acc.created + r.created,
      skippedLinkless: acc.skippedLinkless + r.skippedLinkless,
      delisted: acc.delisted + r.delisted,
      failed: acc.failed + (r.ok ? 0 : 1),
    }),
    { sources: 0, found: 0, upserted: 0, created: 0, skippedLinkless: 0, delisted: 0, failed: 0 }
  );
}

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();

    // An empty body is the "scan everything" case, so a missing payload is not
    // an error here.
    const body = await req.json().catch(() => ({}));
    const parsed = scanSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid payload.');
    }

    const startedAt = new Date().toISOString();
    const slug = parsed.data.slug;

    let results: ScrapeResult[];
    if (slug) {
      const result = await scrapeSource(slug);
      if (!result) throw new ApiError(404, `No active source with the slug "${slug}".`);
      results = [result];
    } else {
      results = await runScrape();
    }

    return NextResponse.json({
      ok: true,
      scope: slug ?? 'all',
      startedAt,
      finishedAt: new Date().toISOString(),
      totals: totalsOf(results),
      results,
    });
  } catch (error) {
    return errorHandler(error);
  }
}
