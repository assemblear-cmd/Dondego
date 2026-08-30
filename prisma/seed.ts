import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

import { normalizeEventCategories } from '../src/lib/taxonomy';
import { SOURCE_VENUES } from './sourceVenues';
import { ensureAdminUser, syncCommerceDefaults } from './commerceDefaults';

const prisma = new PrismaClient();

type TicketSeed = { name: string; priceCents: number; quantity: number; sold: number };

type EventSeed = {
  title: string;
  description: string;
  category: string;
  venue: string;
  city: string;
  address: string;
  startsAt: Date;
  endsAt: Date;
  slug: string;
  organizer: 'a' | 'b';
  tickets: TicketSeed[];
};

function img(slug: string): string {
  return `https://picsum.photos/seed/${slug}/800/450`;
}

// Helper to build a same-day event window.
function day(year: number, month: number, date: number, startHour: number, durationHours: number) {
  const startsAt = new Date(year, month - 1, date, startHour, 0, 0);
  const endsAt = new Date(startsAt.getTime() + durationHours * 60 * 60 * 1000);
  return { startsAt, endsAt };
}

const events: EventSeed[] = [
  // --- Teatros de Santiago (repertorio) ---------------------------------
  // Reuse Event.venue as the theater identity; category 'performing-visual-arts'.
  // CLP is zero-decimal: priceCents holds whole pesos, so 15000 is CLP 15.000.
  {
    title: 'Don Giovanni — Ópera en dos actos',
    description:
      'La obra maestra de Mozart regresa al Municipal con una puesta en escena contemporánea y orquesta en vivo. Funciones con sobretítulos en español.',
    category: 'performing-visual-arts',
    venue: 'Teatro Municipal de Santiago',
    city: 'Santiago',
    address: 'Agustinas 794, Santiago, Región Metropolitana',
    ...day(2026, 7, 18, 19, 3),
    slug: 'teatro-municipal-don-giovanni',
    organizer: 'a',
    tickets: [
      { name: 'Galería', priceCents: 12000, quantity: 200, sold: 40 },
      { name: 'Platea', priceCents: 25000, quantity: 150, sold: 65 },
    ],
  },
  {
    title: 'El Lago de los Cisnes — Ballet',
    description:
      'El clásico de Chaikovski interpretado por el Ballet de Santiago, con la Orquesta Filarmónica en el foso. Una velada imperdible para los amantes de la danza.',
    category: 'performing-visual-arts',
    venue: 'Teatro Municipal de Santiago',
    city: 'Santiago',
    address: 'Agustinas 794, Santiago, Región Metropolitana',
    ...day(2026, 8, 9, 20, 3),
    slug: 'teatro-municipal-lago-cisnes',
    organizer: 'a',
    tickets: [
      { name: 'Galería', priceCents: 15000, quantity: 200, sold: 80 },
      { name: 'Platea', priceCents: 45000, quantity: 120, sold: 33 },
    ],
  },
  {
    title: 'Concierto de Gala: Verdi',
    description:
      'Una selección de las arias y coros más célebres de Giuseppe Verdi en una noche de gala con solistas invitados.',
    category: 'performing-visual-arts',
    venue: 'Teatro Municipal de Santiago',
    city: 'Santiago',
    address: 'Agustinas 794, Santiago, Región Metropolitana',
    ...day(2026, 9, 5, 19, 2),
    slug: 'teatro-municipal-gala-verdi',
    organizer: 'a',
    tickets: [{ name: 'Entrada general', priceCents: 18000, quantity: 300, sold: 90 }],
  },
  {
    title: 'Sinfónica: Beethoven 9',
    description:
      'La Novena Sinfonía de Beethoven con coro y orquesta completa. Un cierre de temporada monumental en el Teatro de la Universidad de Chile.',
    category: 'performing-visual-arts',
    venue: 'Teatro Universidad de Chile',
    city: 'Santiago',
    address: 'Av. Providencia 043, Providencia, Santiago',
    ...day(2026, 7, 26, 19, 2),
    slug: 'teatro-uchile-beethoven-9',
    organizer: 'b',
    tickets: [{ name: 'Entrada general', priceCents: 15000, quantity: 400, sold: 120 }],
  },
  {
    title: 'Recital de Piano: Chopin',
    description:
      'Un recorrido íntimo por nocturnos, baladas y polonesas de Frédéric Chopin a cargo de un pianista de renombre internacional.',
    category: 'performing-visual-arts',
    venue: 'Teatro Universidad de Chile',
    city: 'Santiago',
    address: 'Av. Providencia 043, Providencia, Santiago',
    ...day(2026, 8, 30, 20, 2),
    slug: 'teatro-uchile-recital-chopin',
    organizer: 'b',
    tickets: [{ name: 'Entrada general', priceCents: 12000, quantity: 400, sold: 75 }],
  },
  {
    title: 'Antígona — Teatro contemporáneo',
    description:
      'Una relectura contemporánea de la tragedia de Sófocles montada en el Centro GAM, con dramaturgia chilena y elenco local.',
    category: 'performing-visual-arts',
    venue: 'Centro GAM',
    city: 'Santiago',
    address: 'Av. Libertador Bernardo O’Higgins 227, Santiago',
    ...day(2026, 8, 15, 20, 2),
    slug: 'gam-antigona',
    organizer: 'b',
    tickets: [{ name: 'Entrada general', priceCents: 9000, quantity: 250, sold: 60 }],
  },
  {
    title: 'Danza Moderna: Cuerpos en Tránsito',
    description:
      'Compañía de danza contemporánea presenta una obra sobre el movimiento urbano y la migración, con música original en vivo.',
    category: 'performing-visual-arts',
    venue: 'Centro GAM',
    city: 'Santiago',
    address: 'Av. Libertador Bernardo O’Higgins 227, Santiago',
    ...day(2026, 9, 20, 19, 2),
    slug: 'gam-cuerpos-en-transito',
    organizer: 'b',
    tickets: [{ name: 'Entrada general', priceCents: 10000, quantity: 250, sold: 48 }],
  },
];

async function main() {
  // Delete in FK-safe order.
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.ticketType.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = bcrypt.hashSync('password123', 10);

  const organizer = await prisma.user.create({
    data: {
      email: 'organizer@afisha.test',
      name: 'Olivia Organizer',
      role: 'organizer',
      passwordHash,
    },
  });

  const organizer2 = await prisma.user.create({
    data: {
      email: 'studio@afisha.test',
      name: 'Mile High Studio',
      role: 'organizer',
      passwordHash,
    },
  });

  await prisma.user.create({
    data: {
      email: 'visitor@afisha.test',
      name: 'Victor Visitor',
      role: 'visitor',
      passwordHash,
    },
  });

  for (const e of events) {
    const organizerId = e.organizer === 'a' ? organizer.id : organizer2.id;
    await prisma.event.create({
      data: {
        title: e.title,
        description: e.description,
        category: e.category,
        venue: e.venue,
        city: e.city,
        address: e.address,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        coverImage: img(e.slug),
        isPublished: true,
        organizerId,
        ticketTypes: {
          create: e.tickets.map((t) => ({
            name: t.name,
            priceCents: t.priceCents,
            quantity: t.quantity,
            sold: t.sold,
          })),
        },
      },
    });
  }

  // --- Scraped theater aggregator: the source theaters + sample shows -------
  // Sample shows seed the two reference theaters so the list renders before the
  // daily scraper has run. Real shows arrive via runScrape() (cron). The venue
  // list itself lives in prisma/sourceVenues.ts (shared with sync-theaters.ts).
  await prisma.show.deleteMany();
  await prisma.theater.deleteMany();

  // Sample links point at an event page, not at the venue's homepage: a
  // listing that cannot be opened is deleted by the cleanup (see
  // src/lib/data/showQuery.ts).
  const sampleShows: Record<
    string,
    { externalId: string; title: string; startsAt: Date; priceCents: number; sourceUrl: string }[]
  > = {
    'municipal-santiago': [
      { externalId: 'sample-municipal-don-giovanni', title: 'Don Giovanni — Ópera', startsAt: day(2026, 7, 18, 19, 3).startsAt, priceCents: 25000, sourceUrl: 'https://www.municipal.cl/evento/don-giovanni' },
      { externalId: 'sample-municipal-lago-cisnes', title: 'El Lago de los Cisnes — Ballet', startsAt: day(2026, 8, 9, 20, 3).startsAt, priceCents: 30000, sourceUrl: 'https://www.municipal.cl/evento/el-lago-de-los-cisnes' },
    ],
    gam: [
      { externalId: 'sample-gam-antigona', title: 'Antígona — Teatro contemporáneo', startsAt: day(2026, 8, 15, 20, 2).startsAt, priceCents: 9000, sourceUrl: 'https://www.gam.cl/actividad/antigona' },
      { externalId: 'sample-gam-danza', title: 'Danza Moderna: Cuerpos en Tránsito', startsAt: day(2026, 9, 20, 19, 2).startsAt, priceCents: 10000, sourceUrl: 'https://www.gam.cl/actividad/cuerpos-en-transito' },
    ],
  };

  for (const t of SOURCE_VENUES) {
    const theater = await prisma.theater.create({
      data: {
        slug: t.slug,
        name: t.name,
        website: t.website,
        eventSources: t.eventSources ?? [t.website],
        adapter: t.adapter,
        categories: t.categories,
        city: 'Santiago',
      },
    });
    for (const s of sampleShows[t.slug] ?? []) {
      await prisma.show.create({
        data: {
          theaterId: theater.id,
          externalId: s.externalId,
          title: s.title,
          startsAt: s.startsAt,
          category: 'teatro',
          categories: normalizeEventCategories(s.title),
          priceCents: s.priceCents,
          currency: 'CLP',
          sourceUrl: s.sourceUrl,
        },
      });
    }
  }

  const theaterCount = await prisma.theater.count();
  const showCount = await prisma.show.count();
  console.log(`  Theaters:     ${theaterCount}`);
  console.log(`  Shows:        ${showCount}`);

  const eventCount = await prisma.event.count();
  const ticketCount = await prisma.ticketType.count();

  // Organizer/commerce module defaults: 7 homepage tiles, promo services
  // (incl. the CLP 20,000 scanner add-on), and the admin account.
  await syncCommerceDefaults(prisma);
  const adminEmail = await ensureAdminUser(prisma);
  console.log(`  Homepage tiles: ${await prisma.homepageTile.count()}`);
  console.log(`  Promo services: ${await prisma.promoService.count()}`);
  console.log(`  Admin user:     ${adminEmail}`);

  console.log('Seed complete.');
  console.log(`  Users:        3`);
  console.log(`  Events:       ${eventCount}`);
  console.log(`  Ticket types: ${ticketCount}`);
  console.log('');
  console.log('Demo credentials (password for all: password123):');
  console.log('  Organizer 1: organizer@afisha.test');
  console.log('  Organizer 2: studio@afisha.test');
  console.log('  Visitor:     visitor@afisha.test');
}

/**
 * Refuses to seed anything that is not a local database.
 *
 * `db:reset` runs `prisma db push --force-reset` and then this file, so between
 * them they drop and repopulate whatever `DATABASE_URL` happens to point at —
 * and a local `.env` has pointed at a production database before now. The guard
 * reads the host rather than NODE_ENV, because the dangerous case is precisely
 * the one where someone is on their own machine with the wrong URL loaded.
 *
 * Pass `--force` (or set ALLOW_REMOTE_SEED=1) to seed a remote database on
 * purpose.
 */
function assertLocalDatabase(): void {
  if (process.argv.includes('--force') || process.env.ALLOW_REMOTE_SEED === '1') return;

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set; refusing to seed.');

  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error('DATABASE_URL is not a valid URL; refusing to seed.');
  }

  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === 'db';
  if (!isLocal) {
    throw new Error(
      `Refusing to seed a non-local database (host: ${host}).\n` +
        'This script rewrites rows, and db:reset drops the schema before it runs.\n' +
        'If that is genuinely what you want, re-run with --force.'
    );
  }
}

Promise.resolve()
  .then(assertLocalDatabase)
  .then(main)
  .then(() => prisma.$disconnect())
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    prisma.$disconnect();
    process.exit(1);
  });
