import { NextRequest, NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/cron-auth';
import { revalidateListings } from '@/lib/data/cache';
import { upcomingShowWhere } from '@/lib/data/showFilters';
import {
  INDEXNOW_URL_LIMIT,
  INDEXNOW_WINDOW_HOURS,
  indexNowKey,
  indexNowUrls,
  submitToIndexNow,
  type IndexNowResult,
} from '@/lib/indexnow';
import { prisma } from '@/lib/prisma';

// Publishes a catalogue that something else has already written.
//
// Scraping and cleanup run on a GitHub Actions runner rather than inside this
// app: a full pass covers roughly 200 sources over about three minutes, which
// no free web instance can hold open, and it would be competing with real
// visitors for the same half gigabyte of memory. The runner writes straight to
// the database, which leaves the listings cache here serving yesterday's rows
// until its own window expires. This is the knock on the door after such a run.
//
// Publishing has a second audience. Once the cache is dropped, the pages that
// are new are named to the search engines that take IndexNow, so a listing
// found tonight can be found by a reader tomorrow instead of whenever a
// crawler next comes round. It happens here rather than on the runner because
// the key lives in the site's environment, next to the file that proves it.
//
// Protected by CRON_SECRET, like the other cron targets: the call is cheap but
// it drops a cache that everyone shares.
export const dynamic = 'force-dynamic';

async function announceNewPages(now: Date): Promise<IndexNowResult> {
  // Checked before the database is read, so a site without a key pays nothing.
  if (!indexNowKey()) return submitToIndexNow([]);

  try {
    const since = new Date(now.getTime() - INDEXNOW_WINDOW_HOURS * 60 * 60 * 1000);
    const [shows, events] = await Promise.all([
      // The same rule the listings and the sitemap use, so nothing is
      // announced that the site would not render.
      prisma.show.findMany({
        where: { AND: [upcomingShowWhere(now), { firstSeenAt: { gte: since } }] },
        select: { id: true, title: true },
        orderBy: { firstSeenAt: 'desc' },
        take: INDEXNOW_URL_LIMIT,
      }),
      prisma.event.findMany({
        where: {
          status: 'PUBLISHED',
          isPublished: true,
          createdAt: { gte: since },
          startsAt: { gte: now },
        },
        select: { id: true },
        take: INDEXNOW_URL_LIMIT,
      }),
    ]);
    return await submitToIndexNow(indexNowUrls({ shows, events }));
  } catch (error) {
    // The catalogue is already published; failing to announce it is reported,
    // not raised.
    return {
      status: 'failed',
      urls: 0,
      error: error instanceof Error ? error.message : 'could not read the new pages',
    };
  }
}

export async function POST(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  revalidateListings();

  const now = new Date();
  const indexNow = await announceNewPages(now);

  return NextResponse.json({ revalidatedAt: now.toISOString(), indexNow });
}
