// Puts the hand-checked New Year's Eve list (prisma/newYearEvents.ts) in the
// catalogue, for the /ano-nuevo page and the calendar.
//
//   npm run db:import-new-year
//   npm run db:import-new-year -- --dry-run
//
// Safe to re-run: a row is found again by its own slug and refreshed. Nothing a
// scan brought is touched. The ones without a source of their own hang from a
// "Selección DondeGO" row, which is inactive so that no scan ever visits it.

import { PrismaClient } from '@prisma/client';

import { NEW_YEAR_EVENTS, SELECTION } from './newYearEvents';
import { newYearRow } from './newYearRow';

const prisma = new PrismaClient();

async function main() {
  const dryRun = process.argv.slice(2).includes('--dry-run');

  if (!dryRun) {
    await prisma.theater.upsert({
      where: { slug: SELECTION.slug },
      create: { ...SELECTION, isActive: false },
      update: {},
    });
  }
  const theaters = new Map(
    (await prisma.theater.findMany({ select: { id: true, slug: true } })).map((t) => [t.slug, t.id])
  );

  let written = 0;
  for (const event of NEW_YEAR_EVENTS) {
    const theaterId = theaters.get(event.source);
    if (dryRun) {
      console.log(`  would write: ${event.start}  ${event.title}  [${event.source}]`);
      continue;
    }
    if (!theaterId) {
      console.log(`  skipped, no source "${event.source}": ${event.title}`);
      continue;
    }
    const { externalId, ...data } = newYearRow(event);
    await prisma.show.upsert({
      where: { theaterId_externalId: { theaterId, externalId } },
      create: { theaterId, externalId, ...data },
      update: { ...data, isActive: true, lastSeenAt: new Date() },
    });
    written += 1;
  }
  console.log(`\nListed: ${NEW_YEAR_EVENTS.length}  Written: ${written}`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
