import { prisma } from '../src/lib/prisma';
import { isShowInWindow } from '../src/lib/data/showQuery';
import { SCRAPERS, directEventUrl, genericJsonLdScraper, type ScrapedShow } from '../src/lib/scrapers';
import { weekendDateRange, weekendWindow } from '../src/lib/weekend';

// Answers "is everything the sources offer this weekend actually on the site?".
// Each active source is fetched live, its entries are narrowed to the weekend
// window with the same rule the /fin-de-semana page uses, and the result is
// diffed against what is stored. Run with: npm run db:audit-weekend
//
// Read-only: it never writes to the database. Run `npm run db:scrape` to
// actually pull in whatever it reports as missing.

type Row = {
  theater: string;
  ok: boolean;
  sourceWeekend: number;
  stored: number;
  missing: ScrapedShow[];
  linkless: ScrapedShow[];
  error?: string;
};

function fmt(date: Date | null | undefined): string {
  return date ? date.toISOString().slice(0, 16).replace('T', ' ') : 'no date';
}

async function auditTheater(
  theater: Awaited<ReturnType<typeof prisma.theater.findMany>>[number],
  window: { start: Date; endExclusive: Date }
): Promise<Row> {
  const scraper = (theater.adapter && SCRAPERS[theater.adapter]) || genericJsonLdScraper;

  try {
    const fetched = await scraper.fetchShows(theater);
    const onWeekend = fetched.filter((show) =>
      isShowInWindow(
        { startsAt: show.startsAt ?? null, endsAt: show.endsAt ?? null },
        window.start,
        window.endExclusive
      )
    );
    const linkless = onWeekend.filter((show) => !directEventUrl(show));
    const linked = onWeekend.filter((show) => directEventUrl(show));

    const storedRows = await prisma.show.findMany({
      where: { theaterId: theater.id, externalId: { in: linked.map((s) => s.externalId) } },
      select: { externalId: true },
    });
    const storedIds = new Set(storedRows.map((row) => row.externalId));

    return {
      theater: theater.slug,
      ok: true,
      sourceWeekend: onWeekend.length,
      stored: storedIds.size,
      missing: linked.filter((show) => !storedIds.has(show.externalId)),
      linkless,
    };
  } catch (e) {
    return {
      theater: theater.slug,
      ok: false,
      sourceWeekend: 0,
      stored: 0,
      missing: [],
      linkless: [],
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function main() {
  const keys = weekendWindow();
  const window = weekendDateRange();
  const theaters = await prisma.theater.findMany({ where: { isActive: true }, orderBy: { slug: 'asc' } });

  console.log(`Weekend audit for ${keys.start} – ${keys.end} (${theaters.length} active sources)`);
  console.log(`Window: ${window.start.toISOString()} → ${window.endExclusive.toISOString()}\n`);

  const rows: Row[] = [];
  const CONCURRENCY = 8;
  for (let i = 0; i < theaters.length; i += CONCURRENCY) {
    const batch = theaters.slice(i, i + CONCURRENCY);
    rows.push(...(await Promise.all(batch.map((theater) => auditTheater(theater, window)))));
  }

  for (const row of rows.filter((r) => r.missing.length > 0)) {
    console.log(`MISSING — ${row.theater} (${row.missing.length} of ${row.sourceWeekend} on the weekend)`);
    for (const show of row.missing) {
      console.log(`    ${fmt(show.startsAt)}  ${show.title}  ${directEventUrl(show)}`);
    }
  }

  for (const row of rows.filter((r) => r.linkless.length > 0)) {
    console.log(`NO EVENT LINK — ${row.theater} (${row.linkless.length} dropped on purpose)`);
    for (const show of row.linkless) {
      console.log(`    ${fmt(show.startsAt)}  ${show.title}`);
    }
  }

  for (const row of rows.filter((r) => !r.ok)) {
    console.log(`SOURCE FAILED — ${row.theater}: ${row.error?.slice(0, 160)}`);
  }

  const storedWeekend = await prisma.show.count({
    where: {
      isActive: true,
      sourceUrl: { not: null },
      NOT: { sourceUrl: '' },
      OR: [
        { startsAt: { gte: window.start, lt: window.endExclusive } },
        { startsAt: { lt: window.start }, endsAt: { gte: window.start } },
      ],
    },
  });
  const totals = rows.reduce(
    (acc, row) => ({
      sourceWeekend: acc.sourceWeekend + row.sourceWeekend,
      missing: acc.missing + row.missing.length,
      linkless: acc.linkless + row.linkless.length,
      failed: acc.failed + (row.ok ? 0 : 1),
    }),
    { sourceWeekend: 0, missing: 0, linkless: 0, failed: 0 }
  );

  console.log(
    `\n${totals.sourceWeekend} weekend entries across the sources, ` +
      `${totals.missing} missing from the database, ` +
      `${totals.linkless} skipped for having no event link, ` +
      `${totals.failed} sources unreachable.`
  );
  console.log(`${storedWeekend} scraped shows are currently listed for this weekend.`);
  if (totals.missing > 0) console.log('Run `npm run db:scrape` to pull the missing entries in.');
}

main()
  .then(() => prisma.$disconnect())
  .catch((error) => {
    console.error(error);
    prisma.$disconnect();
    process.exit(1);
  });
