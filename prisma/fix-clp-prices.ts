import { PrismaClient } from '@prisma/client';
import { isLegacyClpMinor } from '../src/lib/money';

// One-shot repair for CLP prices stored as pesos * 100.
//
// CLP is a zero-decimal currency, so `priceCents` holds whole pesos (see
// src/lib/money.ts and the TicketType comment in schema.prisma). The seed's
// Santiago block and every scraper used to multiply by 100 before writing,
// which is why a 9.000 CLP play was offered at $900.000 on its event page.
// The writers are fixed; this repairs the rows they already produced.
//
//   npm run db:fix-clp-prices             # dry run: prints every candidate
//   npm run db:fix-clp-prices -- --apply  # writes the corrected prices
//   npm run db:fix-clp-prices -- --min=2000 --apply
//
// A candidate is a CLP amount that is a multiple of 100 and still at least
// `--min` pesos (default 1000) once divided — so a second run is a no-op and
// hand-entered prices below the bound are never touched. Review the dry run
// before applying: a genuine price of round hundreds above the bound would
// also match.

const prisma = new PrismaClient();

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const minArg = args.find((a) => a.startsWith('--min='));
const minAmount = minArg ? Number(minArg.slice('--min='.length)) : 1000;

const clp = (value: number) => `${new Intl.NumberFormat('es-CL').format(value)} CLP`;

async function main() {
  if (!isFinite(minAmount) || minAmount <= 0) {
    throw new Error(`--min must be a positive number, got ${minArg}`);
  }

  console.log(
    `${apply ? 'Applying' : 'Dry run'} — CLP prices stored as pesos * 100, ` +
      `threshold ${clp(minAmount)} after correction.\n`
  );

  // --- Organizer ticket types ---------------------------------------------
  const ticketTypes = await prisma.ticketType.findMany({
    where: { currency: 'CLP' },
    select: {
      id: true,
      name: true,
      priceCents: true,
      event: { select: { id: true, title: true } },
    },
    orderBy: { priceCents: 'desc' },
  });
  const staleTickets = ticketTypes.filter((t) => isLegacyClpMinor(t.priceCents, minAmount));

  console.log(`Ticket types: ${staleTickets.length} of ${ticketTypes.length} CLP rows to correct`);
  for (const t of staleTickets) {
    console.log(
      `  ${t.event.title} · ${t.name}: ${clp(t.priceCents)} → ${clp(t.priceCents / 100)}  [${t.event.id}]`
    );
  }

  // --- Scraped shows -------------------------------------------------------
  const shows = await prisma.show.findMany({
    where: { currency: 'CLP', priceCents: { not: null } },
    select: { id: true, title: true, priceCents: true, theater: { select: { slug: true } } },
    orderBy: { priceCents: 'desc' },
  });
  const staleShows = shows.filter((s) => isLegacyClpMinor(s.priceCents, minAmount));

  console.log(`\nShows: ${staleShows.length} of ${shows.length} priced CLP rows to correct`);
  for (const s of staleShows) {
    console.log(
      `  ${s.theater.slug} · ${s.title}: ${clp(s.priceCents!)} → ${clp(s.priceCents! / 100)}`
    );
  }

  // Orders were placed at the inflated prices; they are financial records, so
  // report them and let a human decide rather than rewriting them here.
  const affectedTicketIds = staleTickets.map((t) => t.id);
  const soldItems = affectedTicketIds.length
    ? await prisma.orderItem.count({ where: { ticketTypeId: { in: affectedTicketIds } } })
    : 0;
  if (soldItems > 0) {
    console.log(
      `\n! ${soldItems} order item(s) reference these ticket types and are left untouched.`
    );
  }

  if (!apply) {
    console.log('\nNothing written. Re-run with --apply to write these changes.');
    return;
  }

  for (const t of staleTickets) {
    await prisma.ticketType.update({
      where: { id: t.id },
      data: { priceCents: t.priceCents / 100 },
    });
  }
  for (const s of staleShows) {
    await prisma.show.update({
      where: { id: s.id },
      data: { priceCents: s.priceCents! / 100 },
    });
  }

  console.log(`\nUpdated ${staleTickets.length} ticket type(s) and ${staleShows.length} show(s).`);
}

main()
  .then(() => prisma.$disconnect())
  .catch((error) => {
    console.error(error);
    prisma.$disconnect();
    process.exit(1);
  });
