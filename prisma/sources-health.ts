import { getHiddenShowCounts, getSourceHealth, isProblem } from '../src/lib/data/sourceHealth';
import { prisma } from '../src/lib/prisma';

// Scrape health per source: is the daily cron running, which venues are
// failing, and how many of their shows the site can actually list.
//
//   npm run db:sources-health
//   npm run db:sources-health -- --all      # include healthy sources
//   npm run db:sources-health -- --stale-hours=48
//
// Exits 1 when any source needs attention, so it can gate a deploy or drive
// an external monitor.

const args = process.argv.slice(2);
const showAll = args.includes('--all');
const staleArg = args.find((a) => a.startsWith('--stale-hours='));
const staleHours = staleArg ? Number(staleArg.slice('--stale-hours='.length)) : undefined;

const STATUS_MARK: Record<string, string> = {
  ok: 'ok     ',
  empty: 'EMPTY  ',
  stale: 'STALE  ',
  failing: 'FAILING',
  never: 'NEVER  ',
};

function ago(date: Date | null, now: Date): string {
  if (!date) return 'never';
  const hours = (now.getTime() - date.getTime()) / 3_600_000;
  if (hours < 1) return `${Math.round(hours * 60)}m ago`;
  if (hours < 48) return `${Math.round(hours)}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

async function main() {
  if (staleArg && (!isFinite(staleHours!) || staleHours! <= 0)) {
    throw new Error(`--stale-hours must be a positive number, got ${staleArg}`);
  }

  const report = await getSourceHealth({ staleHours });
  const hidden = await getHiddenShowCounts(report.generatedAt);
  const rows = showAll ? report.sources : report.sources.filter((s) => isProblem(s.status));

  console.log(
    `Sources at ${report.generatedAt.toISOString()} — ${report.totals.sources} active, ` +
      `${report.totals.ok} healthy, ${report.totals.problems} need attention ` +
      `(stale after ${report.staleHours}h)\n`
  );

  if (rows.length === 0) {
    console.log('  Every source is healthy.\n');
  }

  for (const s of rows) {
    console.log(
      `  ${STATUS_MARK[s.status] ?? s.status}  ${s.slug.padEnd(26)} ` +
        `listable ${String(s.listable).padStart(4)}  scraped ${ago(s.lastScrapedAt, report.generatedAt)}` +
        `${s.adapter ? `  [${s.adapter}]` : '  [generic]'}`
    );
    if (s.lastError) console.log(`            error: ${s.lastError.slice(0, 160)}`);
    if (s.missingSourceUrl > 0) console.log(`            ${s.missingSourceUrl} show(s) with no source link — hidden from the site`);
    if (s.unseen > 0) console.log(`            ${s.unseen} show(s) unseen for over a week — retired by the cleanup cron`);
  }

  console.log(
    `\nShows: ${hidden.listable} listed on the site · ` +
      `${hidden.missingSourceUrl} live without a source link · ` +
      `${hidden.past} live but already past (the cleanup cron deletes these)`
  );

  if (!showAll && report.totals.problems > 0) {
    console.log('\nRe-run with --all to see the healthy sources too.');
  }

  if (report.totals.problems > 0) process.exitCode = 1;
}

main()
  .then(() => prisma.$disconnect())
  .catch((error) => {
    console.error(error);
    prisma.$disconnect();
    process.exit(1);
  });
