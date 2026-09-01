import { PrismaClient } from '@prisma/client';
import { canonicalExternalId, planExternalIdMigration } from '../src/lib/scrapers/externalId';

// Brings every stored show id to the current identity rule, in one pass over
// the whole catalogue.
//
// `Show.externalId` used to hold the href exactly as the source printed it, so
// a site that restyled its own links — tmlascondes.cl dropping `www.` from
// /estrenos/ — was read as having replaced its whole repertoire. Four concerts
// ended up listed twice on the same day, and retirement could not clear the
// old rows because their URLs still answer 200 by redirecting to the new ones.
// See src/lib/scrapers/externalId.ts.
//
// A scan already repairs each venue it touches, so this is not a step anyone
// has to remember: it is for seeing what the repair will do before a scan does
// it, and for settling venues that are no longer scraped.
//
//   npm run db:canonicalize-show-ids             # dry run: prints every change
//   npm run db:canonicalize-show-ids -- --apply  # writes them

const prisma = new PrismaClient();
const apply = process.argv.slice(2).includes('--apply');

async function main() {
  const shows = await prisma.show.findMany({
    select: {
      id: true,
      theaterId: true,
      externalId: true,
      title: true,
      firstSeenAt: true,
      lastSeenAt: true,
    },
  });
  const byId = new Map(shows.map((show) => [show.id, show]));

  let renamed = 0;
  let merged = 0;

  // Per venue, because `externalId` is only unique within one.
  const venues = new Map<string, typeof shows>();
  for (const show of shows) venues.set(show.theaterId, [...(venues.get(show.theaterId) ?? []), show]);

  for (const rows of venues.values()) {
    const { renames, deleteIds } = planExternalIdMigration(rows);

    for (const id of deleteIds) {
      const dup = byId.get(id)!;
      console.log(
        `merge  ${dup.title} — ${dup.externalId}\n` +
          `       into ${canonicalExternalId(dup.externalId)}`
      );
      merged++;
    }
    for (const rename of renames) {
      const keep = byId.get(rename.id)!;
      if (keep.externalId === rename.externalId) continue;
      console.log(`rename ${keep.title}\n       ${keep.externalId}\n    -> ${rename.externalId}`);
      renamed++;
    }

    if (!apply) continue;

    // Duplicates go first: a survivor cannot take the canonical id while a
    // sibling still holds it.
    if (deleteIds.length > 0) await prisma.show.deleteMany({ where: { id: { in: deleteIds } } });
    for (const rename of renames) {
      await prisma.show.update({
        where: { id: rename.id },
        data: { externalId: rename.externalId, firstSeenAt: rename.firstSeenAt },
      });
    }
  }

  console.log(
    `\n${apply ? 'Applied' : 'Dry run'}: ${renamed} id${renamed === 1 ? '' : 's'} rewritten, ` +
      `${merged} duplicate row${merged === 1 ? '' : 's'} merged, ${shows.length} shows scanned.`
  );
  if (!apply && (renamed || merged)) console.log('Re-run with -- --apply to write.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
