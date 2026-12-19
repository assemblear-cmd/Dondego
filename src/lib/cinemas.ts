// The cinemas of Santiago this site knows the whereabouts of.
//
// A programme page says what is on and when; it rarely says where the cinema
// is in a form a map can use. This table is that missing half, keyed the way a
// film row names its cinema (lib/film.ts): a venue read directly by its
// Theater slug, a multiplex by `<chain>:<the chain's own id>`. What a source
// does publish about a cinema wins over this table — it only fills gaps.

export interface CinemaInfo {
  name: string;
  chain?: string | null;
  address?: string | null;
  comuna?: string | null;
  lat: number;
  lng: number;
  url?: string | null;
}

const HOUSES: Record<string, CinemaInfo & { alsoListedAs?: string[] }> = {
  'cine-arte-normandie': {
    name: 'Cine Arte Normandie',
    address: 'Tarapacá 1181',
    comuna: 'Santiago',
    lat: -33.44738,
    lng: -70.65205,
    url: 'https://normandie.cl/',
    alsoListedAs: ['normandie', 'cine-normandie'],
  },
  'cine-el-biografo': {
    name: 'Cine El Biógrafo',
    address: 'José Victorino Lastarria 181',
    comuna: 'Santiago',
    lat: -33.43849,
    lng: -70.64098,
    url: 'https://elbiografo.cl/',
    alsoListedAs: ['el-biografo', 'cine-arte-el-biografo'],
  },
  'sala-nemesio': {
    name: 'Sala Nemesio',
    address: 'Av. Alcalde Fernando Castillo Velasco 8580',
    comuna: 'La Reina',
    lat: -33.45055,
    lng: -70.54335,
    url: 'https://salanemesio.cl/',
  },
  'sala-k': {
    name: 'Sala K',
    address: 'Universidad Mayor, Santo Domingo 711',
    comuna: 'Santiago',
    lat: -33.4355,
    lng: -70.6477,
    url: 'https://www.salak.cl',
  },
  'cineteca-nacional-chile': {
    name: 'Cineteca Nacional de Chile',
    address: 'Centro Cultural La Moneda, Plaza de la Ciudadanía 26',
    comuna: 'Santiago',
    lat: -33.44342,
    lng: -70.65367,
    url: 'https://cinetecanacional.gob.cl/',
    alsoListedAs: ['cineteca-nacional', 'cineteca-nacional-de-chile'],
  },
  'centro-arte-alameda': {
    name: 'Centro Arte Alameda',
    address: "Av. Libertador Bernardo O'Higgins 139",
    comuna: 'Santiago',
    lat: -33.43769,
    lng: -70.63767,
    url: 'https://centroartealameda.cl/',
    alsoListedAs: ['cine-arte-alameda'],
  },
  'cine-uc': {
    name: 'Cine UC',
    address: "Av. Libertador Bernardo O'Higgins 390",
    comuna: 'Santiago',
    lat: -33.44111,
    lng: -70.64124,
    url: 'https://extension.uc.cl/cine-uc/',
  },
};

/** Every cinema by each key it may be named with. */
export const CINEMAS: Record<string, CinemaInfo> = Object.fromEntries(
  Object.entries(HOUSES).flatMap(([key, { alsoListedAs = [], ...info }]) =>
    [key, ...alsoListedAs].map((alias) => [alias, info])
  )
);
