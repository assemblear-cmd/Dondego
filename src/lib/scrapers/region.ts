// Is this event in Santiago?
//
// Every venue in the catalogue is a Santiago one, so nothing had to ask before.
// A ticketera is different: PuntoTicket and Ticketmaster sell for the whole
// country, and their feeds mix Providencia with Punta Arenas. This site is a
// Santiago listing, so the national feeds are cut down to the Metropolitan
// Region before anything is stored.
//
// The only location either source gives is prose — "Movistar Arena - Santiago
// Centro", or a city/province pair that is sometimes "Region Metropolitana",
// sometimes "Santiago", sometimes a street address. So the test is: does the
// text name a comuna of the Metropolitan Region, or the region itself?

const REGION_NAMES = ['region metropolitana', 'metropolitana de santiago'];

// The comunas of the Región Metropolitana, minus two whose names are shared
// with places elsewhere in Chile: "San Pedro" (also in Bío Bío and Atacama, and
// the opening of San Pedro de Atacama) and "El Monte". Both are rural comunas
// that put on no ticketed events, so leaving them out costs nothing and stops a
// Norte Grande festival from reading as Santiago.
export const RM_COMUNAS = [
  'santiago', 'cerrillos', 'cerro navia', 'conchali', 'el bosque', 'estacion central',
  'huechuraba', 'independencia', 'la cisterna', 'la florida', 'la granja', 'la pintana',
  'la reina', 'las condes', 'lo barnechea', 'lo espejo', 'lo prado', 'macul', 'maipu',
  'nunoa', 'pedro aguirre cerda', 'penalolen', 'providencia', 'pudahuel', 'quilicura',
  'quinta normal', 'recoleta', 'renca', 'san joaquin', 'san miguel', 'san ramon',
  'vitacura', 'puente alto', 'pirque', 'san jose de maipo', 'colina', 'lampa', 'tiltil',
  'san bernardo', 'buin', 'calera de tango', 'paine', 'melipilla', 'alhue', 'curacavi',
  'maria pinto', 'talagante', 'isla de maipo', 'padre hurtado', 'penaflor',
];

const PLACE_NAMES = [...REGION_NAMES, ...RM_COMUNAS];

/** Lowercase, accents removed, punctuation flattened to single spaces. */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * True when any of the given strings names the Metropolitan Region or one of
 * its comunas. Matching is on whole words, so "Concepción" never passes for
 * "Colina" and "Ñuñoa" is found however the source spelled its tilde.
 */
export function isSantiagoRegion(...texts: (string | null | undefined)[]): boolean {
  const haystacks = texts
    .filter((t): t is string => Boolean(t))
    .map((t) => ` ${normalize(t)} `);
  if (haystacks.length === 0) return false;
  return PLACE_NAMES.some((place) => haystacks.some((text) => text.includes(` ${place} `)));
}
