import { NextResponse } from 'next/server';
import { errorHandler } from '@/lib/api-error';
import { getUpcomingShows } from '@/lib/data/shows';
import { mobileCategoryCounts } from '@/lib/mobile/events';

// Count-driven category strip: only non-empty categories, ordered by count
// desc with taxonomy order as tie-breaker. Clients render the server order
// unchanged (product invariant).

// It reads nothing from the request. Up to Next 14 that alone had it built once
// and refreshed on the listings' window; from 15 a GET handler runs for every
// request unless it says otherwise, so it says so.
export const dynamic = 'force-static';
// LISTING_REVALIDATE_SECONDS, written out: Next reads this without running the file.
export const revalidate = 86400;

export async function GET() {
  try {
    const shows = await getUpcomingShows();
    return NextResponse.json({ categories: mobileCategoryCounts(shows) });
  } catch (error) {
    return errorHandler(error);
  }
}
