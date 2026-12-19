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

/**
 * The multiplexes read through the Vamos al Cine directory, keyed by its
 * address for each (scrapers/vamosAlCine.ts). It prints no addresses, and the
 * comuna it does print is often a neighbouring one, so both come from here;
 * the coordinates are OpenStreetMap's. Cinemark needs no entry: its own feed
 * carries each cinema's position.
 */
const MULTIPLEXES: Record<string, CinemaInfo> = {
  'cineplanet-alameda': { name: 'Cineplanet Alameda', chain: 'Cineplanet', address: "Av. Libertador Bernardo O'Higgins 3470", comuna: 'Estación Central', lat: -33.45288, lng: -70.68264 },
  'cineplanet-costanera': { name: 'Cineplanet Costanera', chain: 'Cineplanet', address: 'Av. Andrés Bello 2461', comuna: 'Providencia', lat: -33.41824, lng: -70.60669 },
  'cineplanet-florida': { name: 'Cineplanet Florida', chain: 'Cineplanet', address: 'Av. Vicuña Mackenna Oriente 6100', comuna: 'La Florida', lat: -33.50939, lng: -70.60821 },
  'cineplanet-independencia': { name: 'Cineplanet Independencia', chain: 'Cineplanet', address: 'Av. Independencia 565', comuna: 'Independencia', lat: -33.42479, lng: -70.6544 },
  'cineplanet-quilin': { name: 'Cineplanet Quilín', chain: 'Cineplanet', address: 'Av. Américo Vespucio 3300', comuna: 'Peñalolén', lat: -33.48784, lng: -70.57697 },
  'cinepolis-arauco-maipu': { name: 'Cinépolis Arauco Maipú', chain: 'Cinépolis', address: 'Av. Américo Vespucio 399', comuna: 'Maipú', lat: -33.48228, lng: -70.75168 },
  'cinepolis-arauco-quilicura': { name: 'Cinépolis Arauco Quilicura', chain: 'Cinépolis', address: "Av. Bernardo O'Higgins 581", comuna: 'Quilicura', lat: -33.36902, lng: -70.72975 },
  'cinepolis-boulevard-terrazas-maipu': { name: 'Cinépolis Boulevard Terrazas Maipú', chain: 'Cinépolis', address: 'Av. Los Pajaritos 2897', comuna: 'Maipú', lat: -33.50081, lng: -70.75628 },
  'cinepolis-casa-costanera': { name: 'Cinépolis Casa Costanera', chain: 'Cinépolis', address: 'Av. Nueva Costanera 3900', comuna: 'Vitacura', lat: -33.39848, lng: -70.59863 },
  'cinepolis-espacio-urbano-melipilla': { name: 'Cinépolis Espacio Urbano Melipilla', chain: 'Cinépolis', address: 'Serrano 395', comuna: 'Melipilla', lat: -33.68439, lng: -71.21309 },
  'cinepolis-espacio-urbano-puente-alto': { name: 'Cinépolis Espacio Urbano Puente Alto', chain: 'Cinépolis', address: null, comuna: 'Puente Alto', lat: -33.59986, lng: -70.57494 },
  'cinepolis-estacion-central': { name: 'Cinépolis Estación Central', chain: 'Cinépolis', address: null, comuna: 'Estación Central', lat: -33.45294, lng: -70.67837 },
  'cinepolis-la-reina': { name: 'Cinépolis La Reina', chain: 'Cinépolis', address: 'Av. Ossa 655', comuna: 'La Reina', lat: -33.44752, lng: -70.57087 },
  'cinepolis-los-dominicos': { name: 'Cinépolis Mall Plaza Los Dominicos', chain: 'Cinépolis', address: 'Av. Padre Hurtado Sur 875', comuna: 'Las Condes', lat: -33.41507, lng: -70.54122 },
  'cinepolis-mall-plaza-sur': { name: 'Cinépolis Mall Plaza Sur', chain: 'Cinépolis', address: null, comuna: 'San Bernardo', lat: -33.63217, lng: -70.70841 },
  'cinepolis-parque-arauco': { name: 'Cinépolis Parque Arauco', chain: 'Cinépolis', address: 'Av. Presidente Kennedy 5413', comuna: 'Las Condes', lat: -33.40206, lng: -70.57796 },
  'cinepolis-paseo-los-dominicos-san-carlos': { name: 'Cinépolis Paseo Los Dominicos (San Carlos)', chain: 'Cinépolis', address: 'Camino El Alba 11969', comuna: 'Las Condes', lat: -33.40203, lng: -70.51455 },
  'cinepolis-paseo-los-trapenses': { name: 'Cinépolis Paseo Los Trapenses', chain: 'Cinépolis', address: 'Camino Los Trapenses 3515', comuna: 'Lo Barnechea', lat: -33.34342, lng: -70.54469 },
  'cinepolis-patio-outlet-la-florida': { name: 'Cinépolis Patio Outlet La Florida', chain: 'Cinépolis', address: 'Rojas Magallanes 1856', comuna: 'La Florida', lat: -33.53509, lng: -70.57102 },
  'cinepolis-patio-outlet-maipu': { name: 'Cinépolis Patio Outlet Maipú', chain: 'Cinépolis', address: 'Av. Lo Espejo 943', comuna: 'Maipú', lat: -33.52291, lng: -70.73395 },
  'cinepolis-plaza-egana': { name: 'Cinépolis Plaza Egaña', chain: 'Cinépolis', address: 'Av. Larraín 5862', comuna: 'La Reina', lat: -33.45211, lng: -70.56976 },
  'cinepolis-san-bernardo': { name: 'Cinépolis San Bernardo', chain: 'Cinépolis', address: 'Eyzaguirre', comuna: 'San Bernardo', lat: -33.59531, lng: -70.70705 },
  'cinepolis-vivo-imperio': { name: 'Cinépolis Vivo Imperio', chain: 'Cinépolis', address: 'Huérfanos 830', comuna: 'Santiago', lat: -33.43987, lng: -70.64868 },
  'muvix-muvix-la-fabrica': { name: 'Muvix La Fábrica', chain: 'Muvix', address: 'Av. Alcalde Carlos Valdovinos 200', comuna: 'San Joaquín', lat: -33.4868, lng: -70.62737 },
};

/** Every cinema by each key it may be named with. */
export const CINEMAS: Record<string, CinemaInfo> = {
  ...MULTIPLEXES,
  ...Object.fromEntries(
    Object.entries(HOUSES).flatMap(([key, { alsoListedAs = [], ...info }]) =>
      [key, ...alsoListedAs].map((alias) => [alias, info])
    )
  ),
};
