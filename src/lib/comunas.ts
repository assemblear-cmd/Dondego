// Which comuna a place is in.
//
// "Qué hacer en Providencia" and "panoramas Ñuñoa" are searches by
// neighbourhood, and each gets a landing (/providencia, /nunoa — see
// src/lib/landings.ts). The catalogue has no comuna column to answer them
// with, so it is worked out here, from three things:
//
//   - What the listing itself says. The ticketing platforms print the venue
//     as "Teatro Caupolicán - Santiago Centro", and that tail is the comuna.
//   - A table of the venues we know (PLACE_COMUNAS below), by the slug their
//     page is filed under. Most of the venues the site reads directly never
//     say where they are — the GAM's own site does not need to.
//   - The venue's name, when it names its comuna outright ("Teatro Municipal
//     de Las Condes"). Only for the names that cannot mean anything else.
//
// A listing none of the three can place is in no comuna, and is on none of
// those pages. That is the rule the rest of the site follows: say what is
// known and nothing else.
//
// No database and no imports, so the landings' vocabulary and the tests can
// read it freely.

export type Comuna = { slug: string; name: string };

/**
 * The comunas that have an address on the site: Greater Santiago, which is
 * where the catalogue's events are. The rural comunas of the region are left
 * out — nobody searches "panoramas en Alhué" and nothing is listed there.
 *
 * The comuna of Santiago is filed as "Santiago Centro", which is what people
 * and ticket sellers both call it; bare "Santiago" means the whole city.
 */
export const COMUNAS: readonly Comuna[] = [
  { slug: 'santiago-centro', name: 'Santiago Centro' },
  { slug: 'providencia', name: 'Providencia' },
  { slug: 'nunoa', name: 'Ñuñoa' },
  { slug: 'las-condes', name: 'Las Condes' },
  { slug: 'vitacura', name: 'Vitacura' },
  { slug: 'lo-barnechea', name: 'Lo Barnechea' },
  { slug: 'la-reina', name: 'La Reina' },
  { slug: 'recoleta', name: 'Recoleta' },
  { slug: 'independencia', name: 'Independencia' },
  { slug: 'huechuraba', name: 'Huechuraba' },
  { slug: 'estacion-central', name: 'Estación Central' },
  { slug: 'penalolen', name: 'Peñalolén' },
  { slug: 'macul', name: 'Macul' },
  { slug: 'la-florida', name: 'La Florida' },
  { slug: 'san-joaquin', name: 'San Joaquín' },
  { slug: 'san-miguel', name: 'San Miguel' },
  { slug: 'la-cisterna', name: 'La Cisterna' },
  { slug: 'la-granja', name: 'La Granja' },
  { slug: 'maipu', name: 'Maipú' },
  { slug: 'cerrillos', name: 'Cerrillos' },
  { slug: 'quinta-normal', name: 'Quinta Normal' },
  { slug: 'conchali', name: 'Conchalí' },
  { slug: 'quilicura', name: 'Quilicura' },
  { slug: 'renca', name: 'Renca' },
  { slug: 'pudahuel', name: 'Pudahuel' },
  { slug: 'puente-alto', name: 'Puente Alto' },
  { slug: 'san-bernardo', name: 'San Bernardo' },
  { slug: 'penaflor', name: 'Peñaflor' },
];

/** The comunas linked from every page's footer: where most of the catalogue is. */
export const FEATURED_COMUNAS: readonly string[] = [
  'santiago-centro',
  'providencia',
  'nunoa',
  'las-condes',
  'vitacura',
  'recoleta',
];

/** Lowercase, accents removed, punctuation flattened to single spaces. */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const BY_SLUG = new Map(COMUNAS.map((comuna) => [comuna.slug, comuna]));
const BY_FOLDED_NAME = new Map(COMUNAS.map((comuna) => [fold(comuna.name), comuna.slug]));
// As a venue's tail, "Santiago" is the comuna: "Teatro Coliseo - Santiago".
BY_FOLDED_NAME.set('santiago', 'santiago-centro');

export function comunaBySlug(slug: string): Comuna | null {
  return BY_SLUG.get(slug) ?? null;
}

export function comunaName(slug: string): string {
  return BY_SLUG.get(slug)?.name ?? slug;
}

/** The comuna a piece of text is the name of — the whole text, not a mention. */
export function comunaFromText(text: string | null | undefined): string | null {
  return text ? (BY_FOLDED_NAME.get(fold(text)) ?? null) : null;
}

// Names that are safe to read out of a venue's own name. Left out on purpose:
// "Santiago" (every other hotel is the "… Santiago"), "San Joaquín" (the UC
// campus of that name is in Macul), "Quinta Normal" (the park is in Santiago
// Centro), "San Miguel" and "La Granja" (a club, a church or a farm as often
// as the comuna).
const NAMED_IN_VENUE: readonly string[] = [
  'santiago-centro',
  'providencia',
  'nunoa',
  'las-condes',
  'vitacura',
  'lo-barnechea',
  'la-reina',
  'recoleta',
  'independencia',
  'huechuraba',
  'estacion-central',
  'penalolen',
  'macul',
  'la-florida',
  'la-cisterna',
  'maipu',
  'cerrillos',
  'conchali',
  'quilicura',
  'renca',
  'pudahuel',
  'puente-alto',
  'san-bernardo',
  'penaflor',
];

/** The comuna a venue's name spells out, as whole words: "Sambolio Peñalolén". */
export function comunaInName(name: string): string | null {
  const haystack = ` ${fold(name)} `;
  return NAMED_IN_VENUE.find((slug) => haystack.includes(` ${fold(comunaName(slug))} `)) ?? null;
}

/**
 * Venues whose comuna is known but never printed, by the slug their page is
 * filed under (/lugares/<slug>). Both a venue's own slug and the spelling a
 * platform gives it are listed where the two differ.
 *
 * Only what is certain goes here. A venue on a comuna's border, or one whose
 * address was not checked, is better left unplaced than put on the wrong page.
 */
const PLACE_COMUNAS: Record<string, readonly string[]> = {
  'santiago-centro': [
    'municipal-santiago',
    'gam',
    'centro-cultural-ceina',
    'teatro-ceina',
    'centro-arte-alameda',
    'cineteca-nacional-chile',
    'centro-cultural-la-moneda',
    'teatro-caupolican',
    'teatro-coliseo',
    'teatro-cariola',
    'movistar-arena-santiago',
    'teatro-la-cupula',
    'fantasilandia',
    'teatro-nacional-chileno',
    'teatro-ictus',
    'teatro-camilo-henriquez',
    'teatro-teleton',
    'detuch',
    'sala-agustin-sire-morande-750',
    'biblioteca-de-santiago',
    'biblioteca-nacional-chile',
    'museo-memoria-derechos-humanos',
    'museo-nacional-bellas-artes',
    'museo-arte-contemporaneo',
    'anfiteatro-bellas-artes',
    'mavi-uc',
    'museo-chileno-arte-precolombino',
    'museo-historico-nacional',
    'museo-violeta-parra',
    'museo-colonial-san-francisco',
    'museo-bomberos-santiago',
    'museo-solidaridad-salvador-allende',
    'museo-taller',
    'museo-del-sonido',
    'museo-educacion-gabriela-mistral',
    'centro-cultural-estacion-mapocho',
    'centro-extension-uc-alameda',
    'cine-uc',
    'cine-arte-normandie',
    'palacio-pereira',
    'club-de-la-union-santiago',
    'blondie-santiago',
    'balmaceda-arte-joven',
    'club-hipico-santiago',
    'centro-nave',
    'espacio-diana',
  ],
  providencia: [
    'teatro-el-cachafaz',
    'teatro-cachafaz',
    'teatro-la-memoria',
    'teatro-finis-terrae',
    'teatro-nescafe-de-las-artes',
    'teatro-oriente',
    'teatro-san-gines',
    'teatro-mori-bellavista',
    'teatro-bellavista',
    'teatro-centro-de-extension-oriente-uc',
    'fundacion-cultural-providencia',
    'centro-cultural-espana-santiago',
    'museo-benjamin-vicuna-mackenna',
    'parque-de-las-esculturas',
    'la-chascona',
    'goethe-institut-santiago',
    'sala-master-radio-uchile',
    'club-la-feria',
    'club-subterraneo',
    'centro-costanera',
    'hard-rock-cafe-santiago',
    'cora-venue-cenco-costanera-piso-5',
  ],
  nunoa: [
    'teatro-uc',
    'teatro-nunoa',
    'casa-cultura-nunoa',
    'estadio-nacional-santiago',
    'parque-estadio-nacional',
    'la-batuta',
    'aula-magna-manuel-de-salas',
  ],
  'las-condes': [
    'municipal-las-condes',
    'corporacion-cultural-las-condes',
    'fundacion-corpartes-ca660',
    'centro-cultural-ca660-de-la-fundacion-corpartes',
    'ca660',
    'claro-arena',
    'centroparque',
    'parque-araucano',
    'teatro-mori-parque-arauco',
    'parque-juan-pablo-ii',
    'juan-pablo-ii-park',
    'mut',
    'paseo-san-damian',
    'santiago-marriott-hotel',
    'ritz-carlton-santiago',
  ],
  vitacura: [
    'cultural-vitacura',
    'lo-matta-cultural',
    'casapiedra',
    'club-amanda',
    'museo-ralli-santiago',
    'museo-de-la-moda',
    'parque-bicentenario-vitacura',
    'centro-de-eventos-club-manquehue',
  ],
  'lo-barnechea': ['teatro-zoco', 'municipalidad-lo-barnechea'],
  'la-reina': ['centro-cultural-la-reina', 'parque-mahuida', 'parque-padre-hurtado'],
  recoleta: [
    'club-chocolate',
    'club-chocolate-barrio-bellavista',
    'sala-metronomo',
    'sala-scd-bellavista',
    'teatro-sidarte',
    'thelonious-lugar-de-jazz',
    'maestra-vida',
    'bar-el-clan',
    'museo-artes-decorativas',
    'museo-historico-dominico',
  ],
  independencia: ['hipodromo-chile', 'estadio-santa-laura', 'centro-de-eventos-basel'],
  huechuraba: ['espacio-riesco', 'parque-ciudad-empresarial'],
  'estacion-central': [
    'matucana-100',
    'matucana-100-explanada',
    'matucana-100-teatro-principal',
    'planetario-usach',
    'museo-artequin',
  ],
  penalolen: ['centro-cultural-chimkowe', 'teatro-camino'],
  macul: ['estadio-monumental-david-arellano', 'estadio-monumental'],
  'la-florida': ['estadio-bicentenario-la-florida', 'cenco-florida', 'sala-scd-vespucio'],
  'san-joaquin': ['centro-cultural-san-joaquin'],
  'la-cisterna': ['estadio-bicentenario-la-cisterna', 'teatro-aleph'],
  'la-granja': ['museo-interactivo-mirador', 'centro-cultural-espacio-matta'],
  maipu: ['teatro-municipal-maipu'],
  cerrillos: [
    'parque-bicentenario-cerrillos',
    'centro-nacional-de-arte-cerrillos',
    'parque-cerrillos',
  ],
};

const COMUNA_OF_PLACE = new Map(
  Object.entries(PLACE_COMUNAS).flatMap(([comuna, places]) =>
    places.map((place) => [place, comuna] as const)
  )
);

/**
 * The comuna of a place, or null when it is not known.
 *
 * `comuna` is what most of the place's listings say (the tail the platforms
 * print). The table is asked before it: the table was written by hand, and a
 * platform's tail is sometimes the promoter's guess.
 */
export function placeComuna(place: {
  slug: string;
  name: string;
  comuna?: string | null;
}): string | null {
  return (
    COMUNA_OF_PLACE.get(place.slug) ?? comunaFromText(place.comuna) ?? comunaInName(place.name)
  );
}
