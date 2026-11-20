import { NextRequest, NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/cron-auth';
import { revalidateListings } from '@/lib/data/cache';

// Publishes a catalogue that something else has already written.
//
// Scraping and cleanup run on a GitHub Actions runner rather than inside this
// app: a full pass covers roughly 200 sources over about three minutes, which
// no free web instance can hold open, and it would be competing with real
// visitors for the same half gigabyte of memory. The runner writes straight to
// the database, which leaves the listings cache here serving yesterday's rows
// until its own window expires. This is the knock on the door after such a run.
//
// Protected by CRON_SECRET, like the other cron targets: the call is cheap but
// it drops a cache that everyone shares.
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  revalidateListings();

  return NextResponse.json({ revalidatedAt: new Date().toISOString() });
}
