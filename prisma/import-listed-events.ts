// Backfill for the 2026-08-29 coverage audit.
//
// The audit checked Santiago's calendar by hand for 29.08–25.09 and listed the
// events the site was missing, together with the source each came from. The
// sources themselves are the real fix — they are in prisma/sourceVenues.ts with
// adapters behind them, and a scan now finds most of this list on its own.
//
// This script exists for the remainder: entries whose source blocks automated
// reading (Passline answers 403 to every request), and anything a scan has not
// reached. It is deliberately conservative — an event a scraper already found
// is left alone, never duplicated — so it is safe to re-run and safe to run
// either side of a scan:
//
//   npm run db:import-listed-events
//   npm run db:import-listed-events -- --dry-run
//
// Every row below is what the audit recorded, verbatim; nothing is inferred.

import { PrismaClient } from '@prisma/client';

import { santiagoTime } from '../src/lib/scrapers/dates';
import { eventCategoriesFrom } from '../src/lib/taxonomy';

const prisma = new PrismaClient();

interface ListedEvent {
  /** Santiago calendar day, as the audit recorded it. */
  date: string;
  /** Santiago wall-clock start. The audit's "12:00–18:00" keeps its opening time. */
  time: string;
  title: string;
  venue: string;
  /** The source venue this belongs under, as a Theater.slug. */
  theaterSlug: string;
  /** The label the audit gave the source, kept for the report only. */
  source: string;
  sourceUrl: string;
  /** The audit's own genre wording, fed to the shared categoriser. */
  category: string;
}

const LISTED: ListedEvent[] = [
  { date: '2026-08-29', time: '12:00', title: 'Chilenidad — Tradiciones, oficios y saberes', venue: 'Centro Cultural La Moneda', theaterSlug: 'centro-cultural-la-moneda', source: 'Centro Cultural La Moneda', sourceUrl: 'https://www.cclm.cl/actividades-y-talleres/actividades/', category: 'Cultura' },
  { date: '2026-08-29', time: '09:30', title: 'AWS UG Chile + JSCHILE Invierno 2026', venue: 'Santiago', theaterSlug: 'meetup-santiago', source: 'Meetup', sourceUrl: 'https://www.meetup.com/es-es/find/cl--santiago/', category: 'Tech / Meetup' },
  { date: '2026-08-30', time: '07:45', title: 'Trekking Vallecito', venue: 'Lo Barnechea', theaterSlug: 'municipalidad-lo-barnechea', source: 'Municipalidad de Lo Barnechea', sourceUrl: 'https://lobarnechea.cl/eventos/categorias/vecinos/', category: 'Outdoor / Sport' },
  { date: '2026-08-31', time: '19:00', title: 'SUNSET YOGA', venue: 'Santiago', theaterSlug: 'meetup-santiago', source: 'Meetup / FitFam Santiago', sourceUrl: 'https://www.meetup.com/es-ES/find/cl--santiago/chile/', category: 'Wellness / Community' },
  { date: '2026-09-01', time: '06:30', title: 'TUESDAY 5K RUN + HIIT STATIONS', venue: 'Santiago', theaterSlug: 'meetup-santiago', source: 'Meetup / FitFam Santiago', sourceUrl: 'https://www.meetup.com/es-ES/find/cl--santiago/chile/', category: 'Sport / Community' },
  { date: '2026-09-01', time: '11:00', title: 'Taller “Preparándonos para la primavera”', venue: 'Lo Barnechea', theaterSlug: 'municipalidad-lo-barnechea', source: 'Municipalidad de Lo Barnechea', sourceUrl: 'https://lobarnechea.cl/eventos/categorias/vecinos/', category: 'Workshop / Community' },
  { date: '2026-09-01', time: '18:00', title: 'Chile afrodescendiente — Conversatorio sobre arte, literatura y memoria', venue: 'Espacio Lector, CCLM', theaterSlug: 'centro-cultural-la-moneda', source: 'Centro Cultural La Moneda', sourceUrl: 'https://www.cclm.cl/actividades-y-talleres/actividades/', category: 'Talk / Cultura' },
  { date: '2026-09-02', time: '12:00', title: 'Caminamos Reactívandonos', venue: 'Lo Barnechea', theaterSlug: 'municipalidad-lo-barnechea', source: 'Municipalidad de Lo Barnechea', sourceUrl: 'https://lobarnechea.cl/eventos/categorias/vecinos/', category: 'Sport / Community' },
  { date: '2026-09-02', time: '20:00', title: 'Castillo Ilabaca en Centro Arte Alameda', venue: 'Centro Arte Alameda, Arturo Prat 33', theaterSlug: 'centro-arte-alameda', source: 'Passline', sourceUrl: 'https://www.passline.com/venue/centro-arte-alameda', category: 'Concierto' },
  { date: '2026-09-03', time: '11:00', title: 'Hello world! Despegando tu primera landing page en AWS', venue: 'Duoc UC Plaza Vespucio', theaterSlug: 'meetup-santiago', source: 'Meetup', sourceUrl: 'https://www.meetup.com/es-es/find/cl--santiago/', category: 'Tech / Workshop' },
  { date: '2026-09-03', time: '17:30', title: 'De Hipervisores a Kubernetes: Virtualización con Red Hat OpenShift', venue: 'Santiago', theaterSlug: 'meetup-santiago', source: 'Meetup / Red Hat User Group Chile', sourceUrl: 'https://www.meetup.com/es-es/find/cl--santiago/', category: 'Tech / Meetup' },
  { date: '2026-09-04', time: '10:00', title: 'Salón Internacional de la Historieta — Edición 2026', venue: 'Hall Central / Espacio Lector, CCLM', theaterSlug: 'centro-cultural-la-moneda', source: 'Centro Cultural La Moneda', sourceUrl: 'https://www.cclm.cl/actividades-y-talleres/actividades/', category: 'Festival / Cultura' },
  { date: '2026-09-04', time: '20:00', title: 'Nicolás Chandía en Concierto', venue: 'Centro Artesanal Los Dominicos', theaterSlug: 'corporacion-cultural-las-condes', source: 'Corporación Cultural Las Condes', sourceUrl: 'https://www.culturallascondes.cl/2026/08/28/musicos-emergentes-2/', category: 'Concierto' },
  { date: '2026-09-04', time: '19:00', title: 'Candlelight: Disney Canciones de Amor', venue: 'Centro Cultural CEINA', theaterSlug: 'fever-santiago', source: 'Fever', sourceUrl: 'https://feverup.com/es/santiago/candlelight', category: 'Concierto / Experiencia' },
  { date: '2026-09-05', time: '15:00', title: 'Ecos a la distancia: Juventudes, migración y futuro', venue: 'Sala de Cine, CCLM', theaterSlug: 'centro-cultural-la-moneda', source: 'Centro Cultural La Moneda', sourceUrl: 'https://www.cclm.cl/actividades-y-talleres/actividades/', category: 'Talk / Cultura' },
  { date: '2026-09-05', time: '20:00', title: 'El Prestamista', venue: 'Centro Cultural Las Condes', theaterSlug: 'corporacion-cultural-las-condes', source: 'Corporación Cultural Las Condes', sourceUrl: 'https://www.culturallascondes.cl/2026/08/11/el-prestamista/', category: 'Teatro' },
  { date: '2026-09-08', time: '17:00', title: 'Feria EducationUSA 2026 — Santiago', venue: 'The Ritz-Carlton, Las Condes', theaterSlug: 'eventbrite-santiago', source: 'Eventbrite', sourceUrl: 'https://amp.eventbrite.cl/ttd/chile--santiago/', category: 'Educación / Feria' },
  { date: '2026-09-08', time: '18:00', title: 'GameDev Planet Septiembre 2026', venue: 'Plataforma Cultural Campus JGM', theaterSlug: 'eventbrite-santiago', source: 'Eventbrite', sourceUrl: 'https://amp.eventbrite.cl/ttd/chile--santiago/', category: 'Tech / GameDev' },
  { date: '2026-09-11', time: '19:00', title: 'Candlelight: Mozart vs Beethoven', venue: 'Parroquia Nuestra Señora de Las Mercedes, Los Castaños', theaterSlug: 'fever-santiago', source: 'Fever', sourceUrl: 'https://feverup.com/es/santiago/candlelight', category: 'Concierto / Experiencia' },
  { date: '2026-09-11', time: '21:30', title: 'Candlelight: Tributo a Adele', venue: 'Parroquia Nuestra Señora de Las Mercedes, Los Castaños', theaterSlug: 'fever-santiago', source: 'Fever', sourceUrl: 'https://feverup.com/es/santiago/candlelight', category: 'Concierto / Experiencia' },
  { date: '2026-09-12', time: '19:00', title: 'Candlelight: Tributo a Michael Jackson', venue: 'Centro Cultural CEINA', theaterSlug: 'fever-santiago', source: 'Fever', sourceUrl: 'https://feverup.com/es/santiago/candlelight', category: 'Concierto / Experiencia' },
  { date: '2026-09-17', time: '19:00', title: 'CHAMAL — Cantos y danzas de Chile', venue: 'Centro Cultural CEINA', theaterSlug: 'centro-cultural-ceina', source: 'Passline', sourceUrl: 'https://www.passline.com/venue/teatro-ceina', category: 'Danza / Música' },
  { date: '2026-09-25', time: '20:00', title: 'Yeyo Gupa: Inteligencia Artesanal', venue: 'Centro Artesanal Los Dominicos', theaterSlug: 'corporacion-cultural-las-condes', source: 'Corporación Cultural Las Condes', sourceUrl: 'https://www.culturallascondes.cl/2026/08/28/musicos-emergentes-2/', category: 'Concierto' },
];

/** Comparison form for a title: accents, punctuation and case are noise here. */
function fold(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Whether two titles name the same event, allowing for the wording a source and
 * a hand-written audit line differ by — case, accents, an em-dashed subtitle the
 * source leaves off. One containing the other is the test; both arrive folded,
 * and the shorter must be substantial enough that containment means something.
 */
function sameEvent(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 10 && long.includes(short);
}

function idFor(e: ListedEvent): string {
  return `audit-2026-08-29:${fold(e.title).replace(/ /g, '-').slice(0, 60)}-${e.date}`;
}

function startsAt(e: ListedEvent): Date {
  const [y, m, d] = e.date.split('-').map(Number);
  const [hh, mm] = e.time.split(':').map(Number);
  return santiagoTime(y, m - 1, d, hh, mm);
}

/** The Santiago calendar day an instant falls on, as YYYY-MM-DD. */
function santiagoDay(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

async function main() {
  const dryRun = process.argv.slice(2).includes('--dry-run');

  const theaters = new Map(
    (await prisma.theater.findMany({ select: { id: true, slug: true, categories: true } })).map(
      (t) => [t.slug, t]
    )
  );

  // Everything the scans already hold across the audit's window, so a row a
  // scraper found under its own URL is recognised rather than duplicated. The
  // window is widened by a day at each end: a source that states only the day
  // lands the event at midnight, which can read as the day before.
  const existing = await prisma.show.findMany({
    where: {
      isActive: true,
      startsAt: { gte: santiagoTime(2026, 7, 28), lte: santiagoTime(2026, 8, 27) },
    },
    select: { title: true, startsAt: true, theater: { select: { slug: true } } },
  });
  const seen = existing
    .filter((s) => s.startsAt != null)
    .map((s) => ({ day: santiagoDay(s.startsAt!), title: fold(s.title), slug: s.theater.slug }));

  let created = 0;
  let updated = 0;
  let covered = 0;
  const missingTheaters: string[] = [];

  for (const e of LISTED) {
    const theater = theaters.get(e.theaterSlug);
    if (!theater) {
      missingTheaters.push(`${e.title} → no source venue "${e.theaterSlug}"`);
      continue;
    }

    const at = startsAt(e);
    const neighbouringDays = new Set([
      e.date,
      santiagoDay(new Date(at.getTime() - 864e5)),
      santiagoDay(new Date(at.getTime() + 864e5)),
    ]);
    const already = seen.find(
      (s) => neighbouringDays.has(s.day) && sameEvent(s.title, fold(e.title))
    );
    if (already) {
      covered += 1;
      console.log(`  covered by a scan: ${e.title}  [${already.slug}]`);
      continue;
    }

    const externalId = idFor(e);
    const data = {
      title: e.title,
      startsAt: at,
      venue: e.venue,
      category: e.category,
      categories: eventCategoriesFrom({
        title: e.title,
        category: e.category,
        venue: e.venue,
        venueCategories: theater.categories,
        sourceSlug: theater.slug,
      }),
      // The audit read a price off none of these listings, so none is stated.
      currency: 'CLP',
      sourceUrl: e.sourceUrl,
      isActive: true,
      lastSeenAt: new Date(),
    };

    if (dryRun) {
      console.log(`  would add: ${e.date} ${e.time}  ${e.title}  [${theater.slug}]`);
      created += 1;
      continue;
    }

    const before = await prisma.show.findUnique({
      where: { theaterId_externalId: { theaterId: theater.id, externalId } },
      select: { id: true },
    });
    await prisma.show.upsert({
      where: { theaterId_externalId: { theaterId: theater.id, externalId } },
      create: { theaterId: theater.id, externalId, ...data },
      update: data,
    });
    if (before) updated += 1;
    else created += 1;
    console.log(
      `  ${before ? 'refreshed' : 'added'}: ${e.date} ${e.time}  ${e.title}  [${theater.slug}]`
    );
  }

  console.log('\nAudit list import complete.');
  console.log(`  Listed:                  ${LISTED.length}`);
  console.log(`  Already found by a scan: ${covered}`);
  console.log(`  Added:                   ${created}${dryRun ? ' (dry run — nothing written)' : ''}`);
  console.log(`  Refreshed:               ${updated}`);
  if (missingTheaters.length > 0) {
    console.log('  Skipped — source venue not in the catalogue:');
    for (const line of missingTheaters) console.log(`    ${line}`);
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
