import { normalizeEventCategories, type EventCategory } from '@/lib/taxonomy';

// What a ticketera's own genre label means in our vocabulary.
//
// Venues describe an event by discipline ("Teatro", "Danza", "Ópera"), which
// src/lib/taxonomy.ts already reads. Ticketeras describe it by *genre* instead:
// PuntoTicket files events under Reggaetón, Techno, Rancheras, Post-Hardcore,
// K-Pop, Fonda, Lucha Libre — eighty-odd labels, none of which taxonomy.ts has
// a word for, so all of them would land in `otros`.
//
// The mapping lives here rather than in taxonomy.ts on purpose: these are the
// labels two specific sources print, and widening the shared keyword table with
// bare words like "metal" or "folk" would reclassify events from every other
// source that happens to use them in a synopsis.
const TICKETERA_GENRES: [RegExp, EventCategory][] = [
  // Sport first: "Corrida" is a running race here, not a bullfight, and
  // "Futbol RNH" is how Ticketmaster labels league matches.
  [/f[úu]tbol|futbol|deporte|lucha\s+libre|corrida|competencia|running|marat[óo]n|\bwwe\b|rugby|tenis|b[áa]squet/i, 'deportes'],
  [/festival/i, 'festival'],
  [/feria|expo\b|exhibici[óo]n|muestra/i, 'exposicion'],
  [/humor|comedia|stand\s*up|improvisaci[óo]n/i, 'comedia'],
  [/teatro|[óo]pera|danza|ballet|circo|musical|artes\s+esc[ée]nicas|ilusionismo|magia/i, 'obra-de-teatro'],
  // Club nights and dance-floor genres, above the music list so a techno party
  // is filed as nightlife rather than as a concert.
  [/fiesta|bailable|discoteca|club\s+night|after\b|techno|\bhouse\b|electr[óo]nic|\brave\b|\bdrag\b|perreo/i, 'fiesta-y-vida-nocturna'],
  // Live music by genre. Every one of these is a gig; the audience filters by
  // "concierto", not by "post-hardcore".
  [
    /m[úu]sica|concierto|recital|\bpop\b|\brock\b|\bmetal\b|\bpunk\b|\bska\b|hardcore|metalcore|deathcore|grunge|indie|\bjazz\b|\bblues\b|\bsoul\b|\bfunk\b|\br&b\b|\brap\b|\btrap\b|hip[\s-]?hop|urbano|reggae|\bdub\b|reggaet[óo]n|cumbia|salsa|bachata|merengue|flamenco|tango|folclor|folklor|\bfolk\b|ranchera|corrido|bolero|balada|rom[áa]ntic|nueva\s+ola|cl[áa]sic|sinf[óo]nic|orquesta|coral|c[áa]mara|k-?pop|j-?pop|electro\s+pop|cantautor|tributo|homenaje|vallenato|regional\s+mexicano|samba|pagode|afrobeat|alternativ|\belectro\b|show\s+en\s+vivo/i,
    'concierto',
  ],
  [/charla|conferencia|podcast|conversatorio|seminario|congreso|encuentro/i, 'charla'],
  [/taller|curso|masterclass|\bclase/i, 'curso-taller'],
  [/infantil|familia|\bkids\b|ni[ñn]os/i, 'familia'],
  [/gamer|gaming|videojuego|cosplay|anime|fan\s+meeting/i, 'evento-interactivo'],
  [/experiencia|inmersiv|interactiv/i, 'evento-interactivo'],
  [/fonda|gastronom|cervecer|\bvino\b|degustaci[óo]n/i, 'gastronomia'],
  [/\bcine\b|pel[íi]cula|\bfilm/i, 'cine'],
];

/**
 * Controlled event categories for a ticketera listing.
 *
 * The source's own genre label is read first — it is the one field on these
 * sites filled in by someone who knew what the event was. When no genre
 * matches, the label and the rest of the text fall back to the shared taxonomy,
 * which returns `otros` if it too comes up empty; runScrape then re-derives
 * from what the venue programmes.
 */
export function ticketeraCategories(
  label: string | null | undefined,
  ...text: (string | null | undefined)[]
): EventCategory[] {
  const hits = new Set<EventCategory>();
  if (label) {
    for (const [pattern, category] of TICKETERA_GENRES) {
      if (pattern.test(label)) hits.add(category);
    }
  }
  if (hits.size > 0) return [...hits];

  return normalizeEventCategories([label, ...text].filter(Boolean).join(' '));
}
