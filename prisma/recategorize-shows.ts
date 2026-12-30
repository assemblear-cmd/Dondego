import { PrismaClient } from '@prisma/client';
import { ticketplusStatedCategory } from '../src/lib/scrapers/ticketplusCategories';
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
//   npm run db:recategorize -- --otros           # only rows sitting in `otros`
//   npm run db:recategorize -- --source=ticketplus-chile   # only one source
//
// Ticketplus is read differently from the rest: most of what says which kind an
// event is stands on its page and is not stored, so only the rows that say it in
// their own words are touched. The nightly scrape reads the page and does the
// others; this is for rows whose page it can no longer read.
//
// Idempotent: re-running after an --apply finds nothing to change.

const prisma = new PrismaClient();

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const onlyArg = args.find((a) => a.startsWith('--only='));
const only = onlyArg ? (onlyArg.slice('--only='.length) as EventCategory) : undefined;
// Repair pass: leave rows that already carry a real category alone and only
// revisit the ones that never got one.
const otrosOnly = args.includes('--otros');

const sourceArg = args.find((a) => a.startsWith('--source='));
const source = sourceArg?.slice('--source='.length);

const isUncategorised = (categories: readonly string[]) =>
  categories.length === 0 || categories.every((category) => category === 'otros');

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
      theater: { select: { slug: true, categories: true, adapter: true } },
    },
    orderBy: { startsAt: 'asc' },
  });

  const changes = shows
    .filter((show) => !otrosOnly || isUncategorised(show.categories))
    .filter((show) => !source || show.theater.slug === source)
    .map((show) => ({
      show,
      next: eventCategoriesFrom({
        title: show.title,
        description: show.description,
        venue: show.venue,
        // A source without a bespoke adapter was read by the generic JSON-LD
        // extractor, which stamps every event "teatro" before anything has
        // classified it. That label is a placeholder, not a claim — believing it
        // is what filed Songkick's gigs under stage plays. The live scraper
        // already drops it; these rows were written before it did.
        //
        // The same holds for the adapters that pass no label of their own
        // (Meetup, Eventbrite, Ticketplus): the row was created with the
        // placeholder, and only a venue that really is a theater can mean it.
        category:
          show.theater.adapter &&
          !(show.category === 'teatro' && !show.theater.categories.includes('teatro'))
            ? show.category
            : null,
        // What the source is, for listings whose own text says nothing.
        venueCategories: show.theater.categories,
        sourceSlug: show.theater.slug,
      }),
    }))
    .map(({ show, next }) => {
      if (show.theater.adapter !== 'ticketplus') return { show, next };
      const stated = ticketplusStatedCategory(show);
      return { show, next: stated ? [stated] : (show.categories as EventCategory[]) };
    })
    .filter(({ show, next }) => !sameSet(show.categories, next))
    .filter(({ next }) => !only || next.includes(only));

  console.log(
    `${apply ? 'Applying' : 'Dry run'} — ${shows.length} live shows, ` +
      `${changes.length} would change${otrosOnly ? ' (uncategorised rows only)' : ''}` +
      `${only ? ` (filtered to ${only})` : ''}${source ? ` (source ${source})` : ''}.\n`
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
