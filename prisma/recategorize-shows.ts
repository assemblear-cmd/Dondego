import { PrismaClient } from '@prisma/client';
import { eventCategoriesFrom, type EventCategory } from '../src/lib/taxonomy';

// Re-derives Show.categories with the current rule (src/lib/taxonomy.ts).
//
// Every generically scraped event used to be stored with the hardcoded label
// "teatro", so it became `obra-de-teatro` whatever it actually was, and the
// keyword table had no Spanish tech vocabulary — "Tecnología" never matched the
// English "tech" stem. Between them, that is why /calendario?category=tecnologia
// is empty while events that belong there sit in the database under Theater and
// Other. The scrapers are fixed; this repairs the rows they already wrote,
// without waiting for a re-scrape.
//
//   npm run db:recategorize                  # dry run: prints every change
//   npm run db:recategorize -- --apply
//   npm run db:recategorize -- --only=tecnologia   # preview one category
//
// Idempotent: re-running after an --apply finds nothing to change.

const prisma = new PrismaClient();

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const onlyArg = args.find((a) => a.startsWith('--only='));
const only = onlyArg ? (onlyArg.slice('--only='.length) as EventCategory) : undefined;

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

async function main() {
  const shows = await prisma.show.findMany({
    where: { isActive: true },
    select: {
      id: true,
      title: true,
      description: true,
      venue: true,
      category: true,
      categories: true,
      theater: { select: { slug: true } },
    },
    orderBy: { startsAt: 'asc' },
  });

  const changes = shows
    .map((show) => ({
      show,
      next: eventCategoriesFrom({
        title: show.title,
        description: show.description,
        venue: show.venue,
        category: show.category,
      }),
    }))
    .filter(({ show, next }) => !sameSet(show.categories, next))
    .filter(({ next }) => !only || next.includes(only));

  console.log(
    `${apply ? 'Applying' : 'Dry run'} — ${shows.length} live shows, ` +
      `${changes.length} would change${only ? ` (filtered to ${only})` : ''}.\n`
  );

  const gained = new Map<string, number>();
  for (const { show, next } of changes) {
    for (const category of next) {
      if (!show.categories.includes(category)) {
        gained.set(category, (gained.get(category) ?? 0) + 1);
      }
    }
    console.log(
      `  ${show.theater.slug} · ${show.title.slice(0, 60)}\n` +
        `      ${show.categories.join(', ') || '—'}  →  ${next.join(', ')}`
    );
  }

  if (gained.size > 0) {
    console.log('\nEvents gained per category:');
    for (const [category, count] of [...gained.entries()].sort((a, b) => b[1] - a[1])) {
      console.log(`  ${category.padEnd(24)} +${count}`);
    }
  }

  if (!apply) {
    console.log('\nNothing written. Re-run with --apply to save these categories.');
    return;
  }

  for (const { show, next } of changes) {
    await prisma.show.update({ where: { id: show.id }, data: { categories: next } });
  }
  console.log(`\nUpdated ${changes.length} show(s).`);
}

main()
  .then(() => prisma.$disconnect())
  .catch((error) => {
    console.error(error);
    prisma.$disconnect();
    process.exit(1);
  });
