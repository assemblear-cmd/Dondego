import { NextRequest, NextResponse } from 'next/server';
import { runTelegramPoster } from '@/lib/telegram/poster';
import { isCronAuthorized } from '@/lib/cron-auth';

// Protected cron target for the Telegram channel poster: one poster per run.
//
// Triggered every 6 hours by .github/workflows/telegram-poster.yml rather than
// by a vercel.json entry — this project is on Vercel's Hobby plan, where a
// cron expression running more than once a day fails the deployment.
//
// Use ?dryRun=1 to see what the next run would pick without posting it.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function isDryRun(req: NextRequest): boolean {
  const value = req.nextUrl.searchParams.get('dryRun') ?? req.nextUrl.searchParams.get('dry-run');
  return value === '1' || value === 'true' || value === 'yes';
}

export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const startedAt = new Date().toISOString();
    const result = await runTelegramPoster({ dryRun: isDryRun(req) });

    return NextResponse.json({
      startedAt,
      finishedAt: new Date().toISOString(),
      result,
    });
  } catch (error) {
    // Safe to log: no code path in the client puts the bot token into an
    // error. Cron retries on the next slot rather than in-run, so one bad
    // poster costs at most six hours of channel silence.
    console.error('Telegram poster failed:', error);
    return NextResponse.json({ error: 'Telegram poster failed.' }, { status: 500 });
  }
}
