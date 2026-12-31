// New Year's Eve 2026 → 2027: what the scans do not reach.
//
// Checked by hand on 30–31 December 2026. The scans already bring the big
// ticketed parties; these are the ones behind sources we cannot read
// automatically (Passline) and the bars, hotels and restaurants that announce
// their dinner in the press or on their own page and nowhere else.
//
// Every fact below was printed by the page in `sourceUrl`. A price is the one a
// single adult pays at the door of the plan described; where the source prints
// none there is none here. What was left out, and why, is at the foot.

import { EDITORIAL_SOURCE_SLUG } from '../src/lib/event-href';
import type { EventCategory } from '../src/lib/taxonomy';

export interface NewYearEvent {
  /** Stable, and half of the row's identity: never reuse one for another event. */
  slug: string;
  title: string;
  venue: string;
  /** Santiago wall-clock, `YYYY-MM-DDTHH:mm`; a bare day when no hour is printed. */
  start: string;
  end?: string;
  /** Pesos. */
  price?: number;
  categories: EventCategory[];
  /** Theater.slug the row hangs from. */
  source: string;
  sourceUrl: string;
  description: string;
}

/** The home of what has no source of its own in the catalogue. */
export const SELECTION = {
  slug: EDITORIAL_SOURCE_SLUG,
  name: 'Selección DondeGO',
  website: 'https://dondego.cl/',
  city: 'Santiago',
  // A platform, so a listing is credited to its own venue and not to this row
  // — see lib/event-organizer.ts.
  categories: ['plataforma-cultural'],
};

const PASSLINE = 'passline-chile';
const SELECTED = SELECTION.slug;

const LA_TERCERA =
  'https://www.latercera.com/finde/noticia/gastronomia-de-autor-musica-en-vivo-fiestas-y-mas-14-panoramas-para-celebrar-ano-nuevo/';
const RED_BULL = 'https://www.redbull.com/cl-es/fiestas-ano-nuevo-2027-santiago-entradas-precios';
const EL_MOSTRADOR_HOTELS =
  'https://www.elmostrador.cl/revista-jengibre/panoramas/2026/12/23/ano-nuevo-2027-en-santiago-panoramas-con-cenas-fiestas-y-alojamiento/';
const EL_MOSTRADOR_TABLES =
  'https://www.elmostrador.cl/revista-jengibre/gastronomia/2026/12/26/ano-nuevo-2027-donde-despedir-el-ano-con-una-cena-especial/';

export const NEW_YEAR_EVENTS: NewYearEvent[] = [
  // --- Out in the street ----------------------------------------------------
  {
    slug: 'torre-entel',
    title: 'Año Nuevo en la Torre Entel: drones, pirotecnia y música en vivo',
    venue: 'Torre Entel, Alameda',
    start: '2026-12-31T19:30',
    end: '2027-01-01T01:00',
    price: 0,
    categories: ['festival', 'concierto'],
    source: SELECTED,
    sourceUrl:
      'https://duplos.cl/dato-util/ano-nuevo-2027-fuegos-artificiales-santiago-comunas-panoramas/299660/2026/12/30/',
    description:
      'La fiesta gratuita de Año Nuevo en la Alameda, con Pablito Pesadilla, Amigo de Artistas, Zúmbale Primo y Ráfaga. Shows de drones a las 22:00 y a las 23:53, y a medianoche el espectáculo principal de pirotecnia fría y drones. Hay calles cerradas desde las 15:00 y las Líneas 1 y 3 del Metro funcionan hasta la 01:00 en estaciones seleccionadas.',
  },

  // --- Parties and clubs ----------------------------------------------------
  {
    slug: 'sublime-kinki-rooftop-a19',
    title: 'SUBLIME x KINKI: Año Nuevo Open Bar en Rooftop A19',
    venue: 'Rooftop A19, Las Condes',
    start: '2026-12-31T22:30',
    price: 35000,
    categories: ['fiesta-y-vida-nocturna'],
    source: PASSLINE,
    sourceUrl: 'https://www.passline.com/eventos/sublime-ano-nuevo',
    description:
      'Fiesta de Año Nuevo con barra abierta toda la noche en la azotea de Av. Apoquindo 5421, Las Condes. Mayores de 18 años.',
  },
  {
    slug: 'kitsch-blondie',
    title: 'Año Nuevo Kitsch: 4 pistas de baile en Blondie',
    venue: 'Blondie, Alameda 2879',
    start: '2026-12-31T23:30',
    end: '2027-01-01T07:00',
    price: 22000,
    categories: ['fiesta-y-vida-nocturna'],
    source: PASSLINE,
    sourceUrl: 'https://www.passline.com/eventos/ano-nuevo-kitsch-4-pistas-de-baile',
    description:
      'La fiesta Kitsch recibe el año en Blondie, con cuatro pistas de baile y hits hasta las 07:00. Mayores de 18 años.',
  },
  {
    slug: 'kitsch-club-de-la-union',
    title: 'Año Nuevo Kitsch: Bailongo en el Palacio',
    venue: 'Club de la Unión, Alameda 1091',
    start: '2026-12-31T23:30',
    end: '2027-01-01T06:00',
    price: 22000,
    categories: ['fiesta-y-vida-nocturna'],
    source: PASSLINE,
    sourceUrl: 'https://www.passline.com/eventos/ano-nuevo-kitsch-bailongo-en-el-palacio',
    description:
      'Baile en los salones del Club de la Unión con hits de los 60 a los 2000: onda disco, new wave, eurodance y rock latino. Terraza musical y anfitriones hasta las 06:00.',
  },
  {
    slug: 'the-project-centro-parque',
    title: 'The Project: New Year 2027 en Centro Parque',
    venue: 'Centro Parque, Las Condes',
    start: '2026-12-31T23:55',
    end: '2027-01-01T07:00',
    price: 50000,
    categories: ['fiesta-y-vida-nocturna'],
    source: PASSLINE,
    sourceUrl: 'https://www.passline.com/eventos/the-project-new-year-2027-centro-parque',
    description:
      'Fiesta de Año Nuevo en Centro Parque, Presidente Riesco 5330, con entrada general y sector VIP Friends. Hasta las 07:00.',
  },
  {
    slug: 'adrenalina-matucana-100',
    title: 'Año Nuevo Adrenalina 2027: Blondie en Matucana 100',
    venue: 'Matucana 100, Estación Central',
    start: '2027-01-01T00:30',
    price: 30000,
    categories: ['fiesta-y-vida-nocturna'],
    source: PASSLINE,
    sourceUrl: 'https://www.passline.com/eventos/ano-nuevo-adrenalina-hola-2027-matucana-100_',
    description:
      'Blondie se toma Matucana 100 con dos pistas: Adrenalina, con pop, eurobeat y dance de los 90, y Goes to the Disco, con indie, new wave y nu disco. Preventa $22.000, venta general $25.000 y día del evento $30.000. Mayores de 18 años.',
  },
  {
    slug: 'the-vibe-santa-martina',
    title: 'The Vibe: Año Nuevo 2027 en Hacienda Santa Martina',
    venue: 'Hacienda Santa Martina, Lo Barnechea',
    start: '2027-01-01T00:30',
    end: '2027-01-01T06:30',
    price: 44990,
    categories: ['fiesta-y-vida-nocturna'],
    source: PASSLINE,
    sourceUrl: 'https://www.passline.com/eventos/the-vibe-ano-nuevo-2027-los-trapenses',
    description:
      'Fiesta al aire libre en la precordillera, con varios escenarios y vans de ida y vuelta desde Los Trapenses que se compran aparte. Mayores de 18 años; sector VIP para mayores de 25.',
  },
  {
    slug: 'lets-dance-terraza-arrayan',
    title: "Let's Dance: Año Nuevo 2027 en Terraza Arrayán",
    venue: 'Terraza Arrayán, Lo Barnechea',
    // The page prints 00:00 on the 1st, which this site reads as "no hour
    // given"; a minute earlier is how the other ticketing pages write midnight.
    start: '2026-12-31T23:59',
    price: 19000,
    categories: ['fiesta-y-vida-nocturna'],
    source: PASSLINE,
    sourceUrl:
      'https://www.passline.com/eventos/ano-nuevo-2027-lets-dance-terraza-arrayan-jueves-31-diciembre',
    description:
      'Fiesta de Año Nuevo desde medianoche en Terraza Arrayán, Av. Las Condes 14950, con entrada general y sector VIP frente al escenario.',
  },
  {
    slug: 'bal-le-duc',
    title: 'Año Nuevo Bal-le-Duc 2027: fiesta de larga duración',
    venue: 'Bal-le-Duc, Av. Matta 129',
    start: '2026-12-31T23:30',
    price: 20000,
    categories: ['fiesta-y-vida-nocturna'],
    source: PASSLINE,
    sourceUrl: 'https://www.passline.com/eventos/ano-nuevo-baleduc-2027-fiesta-larga-duracion',
    description:
      'Fiesta de larga duración en Bal-le-Duc. Entrada general $20.000 y preventa $15.000 mientras queden cupos. Mayores de 18 años.',
  },
  {
    slug: 'harvard-bellavista',
    title: 'Un Año Más en Harvard Bellavista',
    venue: 'Harvard Bellavista, Pío Nono 148',
    start: '2026-12-31T22:00',
    price: 5000,
    categories: ['fiesta-y-vida-nocturna'],
    source: PASSLINE,
    sourceUrl: 'https://www.passline.com/eventos/un-ano-mas-harvard-bellavista',
    description:
      'Tres ambientes en pleno barrio Bellavista. La terraza disco es gratis con entrada hasta las 02:00; la preventa de $5.000 vale para los tres ambientes toda la noche. Mayores de 18 años.',
  },
  {
    slug: 'california-cantina',
    title: 'Año Nuevo en California Cantina',
    venue: 'California Cantina, Providencia',
    start: '2027-01-01T01:00',
    end: '2027-01-01T06:00',
    price: 15000,
    categories: ['fiesta-y-vida-nocturna'],
    source: PASSLINE,
    sourceUrl: 'https://www.passline.com/eventos/ano-nuevo-x-california-cantina',
    description:
      'El bar de Las Urbinas 56 abre a la 01:00 con barra abierta hasta las 02:30 incluida en la entrada. Preventas desde $15.000. Mayores de 18 años.',
  },
  {
    slug: 'after-office-rooftop',
    title: 'Año Nuevo After Office: Rooftop Experience + GOAT con Pailita',
    venue: 'After Office, San Francisco 75',
    start: '2026-12-31T23:00',
    end: '2027-01-01T06:00',
    price: 92000,
    categories: ['fiesta-y-vida-nocturna', 'concierto'],
    source: SELECTED,
    sourceUrl: 'https://latiquetera.cl/evento/ano-nuevo-after-office-2027-rooftop-experience',
    description:
      'Cuenta regresiva en la terraza del piso 10, con cóctel, bocados y vista a la Torre Entel, y desde las 00:30 la fiesta GOAT con dos ambientes, barra abierta y Pailita en vivo. El precio es el de Rooftop Experience; la entrada solo a GOAT cuesta menos.',
  },
  {
    slug: 'revolte-cinetica-club-vita',
    title: 'Revolte, Cinética y Disko Fatale: Año Nuevo 2027',
    venue: 'Club Vita, Recoleta',
    start: '2027-01-01T01:00',
    end: '2027-01-01T09:30',
    price: 12000,
    categories: ['fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl:
      'https://vamoh.cl/events/revolte-records-cinetica-disko-fatale-presentan-ano-nuevo-2027-pd3d9/',
    description:
      'Noche de música electrónica y cultura de club en Buenos Aires 207, con dos pistas y Mystery Friend por primera vez en Chile. Entradas de $12.000 a $18.000.',
  },
  {
    slug: 'clubs-omnium',
    title: 'Año Nuevo Clubs 2027 en Sala Gente + Omnium',
    venue: 'Sala Gente y Gran Salón Omnium, Las Condes',
    start: '2026-12-31T23:45',
    end: '2027-01-01T07:00',
    price: 25000,
    categories: ['fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: RED_BULL,
    description:
      'Reggaetón, cinco DJs y barra abierta en dos espacios de Av. Apoquindo 4900, con Rob Rivera, Luciano Hernández, DJ Nic, Nacho Infante y Espe Ramírez. Entradas en Evently.',
  },
  {
    slug: 'one-masquerade-metropolitan',
    title: 'ONE Masquerade Party: Año Nuevo en Metropolitan Santiago',
    venue: 'Metropolitan Santiago, Vitacura',
    start: '2027-01-01T00:30',
    price: 30000,
    categories: ['fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: RED_BULL,
    description:
      'Máscaras, brillo y reggaetón, con dress code Sparkly Black & White. General desde $30.000 y VIP desde $60.000, más cargo por servicio. Entradas en Ticketmaster.',
  },
  {
    slug: 'hilaria-2027',
    title: 'Hilaria 2027: fiesta de Año Nuevo',
    venue: 'Centro de Eventos Hilaria, Huechuraba',
    start: '2027-01-01T00:15',
    end: '2027-01-01T07:00',
    price: 15000,
    categories: ['fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: RED_BULL,
    description:
      'Fiesta de Año Nuevo en Ciudad Empresarial, Av. del Parque 4694. Desde $15.000 más cargo por servicio. Entradas en Evently.',
  },
  {
    slug: 'kiss-and-shoot-teatro-alicia',
    title: 'Kiss & Shoot vs Sublime: Año Nuevo en Teatro Alicia',
    venue: 'Teatro Alicia, Lo Barnechea',
    start: '2027-01-01T01:00',
    end: '2027-01-01T07:00',
    categories: ['fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: RED_BULL,
    description:
      'Reggaetón, pop y hits para salir a bailar después del brindis en casa. Entradas en Prisma Ticket.',
  },
  {
    slug: 'terrazielo-botanico',
    title: 'Terrazielo: Año Nuevo en Botánico',
    venue: 'Centro de Eventos Botánico, Peñalolén',
    start: '2026-12-31T22:00',
    end: '2027-01-01T07:00',
    price: 15000,
    categories: ['fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: RED_BULL,
    description:
      'Fiesta en Av. Diagonal Las Torres 2700, con código de vestimenta semiformal casual. Desde $15.000 más cargo por servicio, según etapa. Mayores de 21 años. Entradas en Ticket Club.',
  },

  // --- Bars -----------------------------------------------------------------
  {
    slug: 'don-clan',
    title: 'Año Nuevo en Don Clan',
    venue: 'Bar Don Clan, Providencia',
    start: '2026-12-31T20:30',
    categories: ['fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: 'https://salirsantiago.com/panorama/ano-nuevo-en-don-clan-115f75d3',
    description:
      'Una noche para recibir el 2027 cantando y brindando, con barra libre de piscola, espumante, vino y cerveza de 20:30 a 22:30.',
  },
  {
    slug: 'backroom',
    title: 'Año Nuevo en Backroom: cena, jazz en vivo y fiesta en la terraza',
    venue: 'Backroom Santiago, Providencia',
    start: '2026-12-31T20:30',
    end: '2027-01-01T03:00',
    price: 40000,
    categories: ['gastronomia', 'concierto'],
    source: SELECTED,
    sourceUrl:
      'https://www.vividor.cl/ano-nuevo-con-cena-de-autor-jazz-en-vivo-y-fiesta-en-su-terraza',
    description:
      'Dos formas de recibir el año en Pérez Valenzuela 1470: cena de cuatro pasos con cuarteto de jazz y barra libre por $140.000, o solo la terraza con DJ y barra libre por $40.000, con ingreso entre las 23:00 y la 01:00.',
  },
  {
    slug: 'luna-bar',
    title: 'Año Nuevo en Luna Bar: rooftop con barra abierta',
    venue: 'Luna Bar, AC Hotel Cenco Costanera',
    start: '2026-12-31T23:30',
    end: '2027-01-01T03:00',
    price: 169000,
    categories: ['fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: LA_TERCERA,
    description:
      'La terraza del piso 17 de Av. Vitacura 130 abre media hora antes de medianoche, con DJ, cotillón y barra abierta hasta las 03:00.',
  },
  {
    slug: 'red2one-w-santiago',
    title: 'Red2One Countdown: Año Nuevo en el rooftop del W Santiago',
    venue: 'Red2One, W Santiago',
    start: '2026-12-31T23:30',
    price: 274000,
    categories: ['fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: LA_TERCERA,
    description:
      'Cuenta regresiva en el piso 21 del W Santiago, Isidora Goyenechea 3000, con DJ en vivo, coctelería y vista panorámica.',
  },

  // --- Dinners --------------------------------------------------------------
  {
    slug: 'noso-w-santiago',
    title: 'Pacífico Nocturno: cena de Año Nuevo en NoSo',
    venue: 'NoSo, W Santiago',
    start: '2026-12-31T19:00',
    price: 220000,
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl: LA_TERCERA,
    description:
      'Cinco tiempos inspirados en el litoral chileno, con maridaje de Viña Casa Silva. Niños $90.000. Cena más fiesta en Red2One: $385.000.',
  },
  {
    slug: 'karai-w-santiago',
    title: 'Cena nikkei de Año Nuevo en Karai by Mitsuharu',
    venue: 'Karai, W Santiago',
    start: '2026-12-31T19:00',
    price: 295000,
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl: LA_TERCERA,
    description:
      'Menú de seis tiempos que cruza técnica japonesa, sabores peruanos y productos locales. Niños $133.000. Cena más fiesta en Red2One: $439.000.',
  },
  {
    slug: 'ritz-carlton',
    title: "New Year's Eve Dinner en The Ritz-Carlton",
    venue: 'The Ritz-Carlton, Las Condes',
    start: '2026-12-31T20:00',
    price: 220000,
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl: LA_TERCERA,
    description:
      'Cena de Año Nuevo con productos chilenos: ostras de Chiloé, locos, langosta grillada y lomo vetado, con vinos Montes y champagne. Niños de 6 a 12 años: $90.000.',
  },
  {
    slug: 'santiago-marriott-jardin-secreto',
    title: 'Jardín Secreto: cena y fiesta de Año Nuevo en Santiago Marriott',
    venue: 'Santiago Marriott, Las Condes',
    start: '2026-12-31T20:00',
    price: 310000,
    categories: ['gastronomia', 'fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: EL_MOSTRADOR_HOTELS,
    description:
      'Cena buffet inspirada en la naturaleza y, desde medianoche, fiesta con banda en vivo, DJ y cotillón. Solo fiesta: $70.000. Av. Presidente Kennedy 5741.',
  },
  {
    slug: 'courtyard-las-condes',
    title: 'Cena y fiesta de Año Nuevo en Courtyard by Marriott',
    venue: 'The Bistro, Courtyard Las Condes',
    start: '2026-12-31T19:30',
    end: '2027-01-01T04:00',
    price: 240000,
    categories: ['gastronomia', 'fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: EL_MOSTRADOR_HOTELS,
    description:
      'Buffet con sabores de Japón y México, ostras y centolla en el séptimo piso, y fiesta con DJ desde las 23:00. Solo fiesta: $70.000. Av. Kennedy 5601.',
  },
  {
    slug: 'sheraton-disco-night-fever',
    title: 'Disco Night Fever 2027 en Sheraton Santiago',
    venue: 'Sheraton Santiago, Providencia',
    start: '2026-12-31T20:00',
    end: '2027-01-01T04:00',
    price: 399000,
    categories: ['gastronomia', 'fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl:
      'https://duplos.cl/panoramas/cena-ano-nuevo-2027-sheraton-santiago-fiesta-disco-menu-precios/299627/2026/12/30/',
    description:
      'Cena buffet y fiesta disco en los jardines y la piscina del hotel, con Los Joseph Band, The Classic Band y DJ Dpelos. Preventa de $355.000 mientras queden cupos. Av. Santa María 1742.',
  },
  {
    slug: 'renaissance-golden-ace',
    title: 'Golden Ace: Año Nuevo en Renaissance Santiago',
    venue: 'Renaissance Santiago, Vitacura',
    start: '2026-12-31T19:30',
    end: '2027-01-01T04:00',
    price: 360000,
    categories: ['gastronomia', 'fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: EL_MOSTRADOR_HOTELS,
    description:
      'Una noche con estética de gran casino: cóctel al atardecer, cena de cuatro tiempos y fiesta con DJ y barra abierta. Solo fiesta: $170.000. Av. Presidente Kennedy 4700.',
  },
  {
    slug: 'four-points-doce-deseos',
    title: 'Doce Deseos: Año Nuevo en Four Points by Sheraton',
    venue: 'Four Points by Sheraton, Providencia',
    start: '2026-12-31T19:00',
    end: '2027-01-01T02:00',
    price: 180000,
    categories: ['gastronomia', 'fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: EL_MOSTRADOR_HOTELS,
    description:
      'Cena buffet con música en vivo y, desde las 23:00, fiesta con DJ, barra abierta y las uvas de medianoche. Niños hasta 15 años: $79.000. Santa Magdalena 111.',
  },
  {
    slug: 'aubrey-nodo',
    title: 'Año Nuevo en una casona patrimonial: Aubrey y Hotel Nodo',
    venue: 'Aubrey Hotel Boutique, Bellavista',
    start: '2026-12-31T21:00',
    end: '2027-01-01T02:30',
    price: 175000,
    categories: ['gastronomia', 'fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: EL_MOSTRADOR_HOTELS,
    description:
      'Cena de tres tiempos, DJ, cotillón y dos horas de barra libre en el barrio Bellavista. Niños: $89.000.',
  },
  {
    slug: 'hotel-debaines',
    title: 'Cena de Año Nuevo en Hotel Debaines',
    venue: 'Hotel Debaines, Santiago Centro',
    start: '2026-12-31T20:00',
    price: 85000,
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl: EL_MOSTRADOR_HOTELS,
    description:
      'Cinco tiempos de cocina chilena junto al Teatro Municipal y brindis de medianoche en la terraza panorámica del décimo piso. Maridaje opcional: $24.000. Agustinas 720.',
  },
  {
    slug: 'mandarin-oriental-senso',
    title: 'Cena de Año Nuevo en Senso, Mandarin Oriental',
    venue: 'Senso, Mandarin Oriental',
    start: '2026-12-31T20:00',
    price: 330000,
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl: 'https://www.sevenrooms.com/experiences/senso/cena-a-o-nuevo-6243315886702592',
    description:
      'Cinco tiempos de inspiración mediterránea con vinos incluidos. Cena más after party: $390.000. Niños de 5 a 12 años: $95.000. Av. Presidente Kennedy 4601.',
  },
  {
    slug: 'mandarin-oriental-matsuri',
    title: 'Año Nuevo en Matsuri, Mandarin Oriental',
    venue: 'Matsuri, Mandarin Oriental',
    start: '2026-12-31T20:00',
    price: 330000,
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl:
      'https://www.sevenrooms.com/experiences/matsuri/a-o-nuevo-en-matsuri-4746890577297408',
    description:
      'Cena de Año Nuevo en el restaurante japonés del Mandarin Oriental. Cena más after party: $390.000. Niños de 5 a 12 años: $95.000. Reserva con prepago.',
  },
  {
    slug: 'novotel-nuna',
    title: 'Carnaval Carioca: Año Nuevo en Novotel Las Condes',
    venue: 'NUNA, Novotel Las Condes',
    start: '2026-12-31T20:00',
    price: 159900,
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl: 'https://www.800.cl/?id=1124&id_Ficha=20281',
    description:
      'Cena y celebración con ritmo de carnaval: barra abierta y estaciones de parrilla, pastas y pescados. Niños: $49.900. Alonso de Córdova 5199.',
  },
  {
    slug: 'intercontinental',
    title: 'Año Nuevo en InterContinental Santiago',
    venue: 'InterContinental Santiago',
    start: '2026-12-31T20:30',
    categories: ['gastronomia', 'fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: 'https://intercontisantiago.com/2027-intercontinental/',
    description:
      'Cóctel, cena buffet, orquesta, DJ, brindis de medianoche, barra abierta y trasnoche. El precio se consulta al reservar.',
  },
  {
    slug: 'club-providencia',
    title: 'Cena de Año Nuevo en Club Providencia',
    venue: 'Club Providencia, Pocuro 2878',
    start: '2026-12-31T20:00',
    end: '2027-01-01T01:00',
    price: 95990,
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl:
      'https://panoramas.clubprovidencia.cl/evento/cena-ano-nuevo-31-de-diciembre-2026/',
    description:
      'Menú de cuatro tiempos con espumante de bienvenida, vino y brindis de Año Nuevo. Socios y Tarjeta Vecino: $76.990. Niños: $26.990.',
  },
  {
    slug: 'les-dix-vins-mut',
    title: 'Cena maridaje de Año Nuevo en Les Dix Vins',
    venue: 'Les Dix Vins, MUT',
    start: '2026-12-31T20:00',
    price: 150000,
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl: 'https://lesdixvins.cl/products/cena-maridaje',
    description:
      'Siete tiempos de cocina francesa con un vino para cada plato, cotillón y brindis de medianoche, en el piso 3 del Mercado Urbano Tobalaba. Llegada entre las 20:00 y las 21:30.',
  },
  {
    slug: 'la-chimenea',
    title: 'Año Nuevo 2027 en La Chimenea',
    venue: 'La Chimenea, Santiago Centro',
    start: '2026-12-31T20:00',
    categories: ['gastronomia', 'fiesta-y-vida-nocturna'],
    source: SELECTED,
    sourceUrl: 'https://comunasantiago.cl/ano-nuevo-santiago/',
    description:
      'Cena de ocho tiempos, con alternativa vegana y menú infantil, seguida de fiesta y servicio de madrugada en Príncipe de Gales 90. La tarifa depende del salón o la terraza.',
  },
  {
    slug: 'lila-pullman',
    title: 'Los sabores del tiempo: cena de Año Nuevo en Lila',
    venue: 'Lila, Pullman Santiago El Bosque',
    start: '2026-12-31T20:00',
    price: 119900,
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl:
      'https://www.elmostrador.cl/revista-jengibre/gastronomia/2026/12/27/ano-nuevo-2027-en-santiago-una-cena-de-fin-de-ano-con-sabores-locales-y-cocina-internacional/',
    description:
      'Platos para compartir, carré de cordero, corvina o ravioles a elección y buffet de postres. Menú infantil: $39.900. Roger de Flor 2770, Las Condes.',
  },
  {
    slug: 'wyndham-pettra',
    title: 'Cena de Año Nuevo en Wyndham Santiago Pettra',
    venue: 'Wyndham Santiago Pettra',
    start: '2026-12-31T19:00',
    price: 99900,
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl:
      'https://www.elmostrador.cl/revista-jengibre/gastronomia/2026/12/28/ano-nuevo-2027-alternativas-para-celebrar-con-una-cena-especial-en-santiago-y-antofagasta/',
    description:
      'Cuatro tiempos con degustación de productos del mar y asado de tira, espumante de bienvenida, cotillón y brindis de medianoche. Niños de 3 a 12 años: $39.900.',
  },
  {
    slug: 'pulperia-santa-elvira',
    title: 'Cena de Año Nuevo en Pulpería Santa Elvira',
    venue: 'Pulpería Santa Elvira, Ñuñoa',
    start: '2026-12-31T19:00',
    price: 130000,
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl: EL_MOSTRADOR_TABLES,
    description:
      'La cocina de temporada del chef Javier Avilés servida al centro de la mesa, con recepción y una copa de espumante. Desde $130.000. Lincoyán 920.',
  },
  {
    slug: 'casa-las-cujas',
    title: 'Cena de Año Nuevo en Casa Las Cujas',
    venue: 'Casa Las Cujas, Vitacura',
    start: '2026-12-31T19:30',
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl: EL_MOSTRADOR_TABLES,
    description:
      'Seis tiempos de pescados y mariscos creados para esta noche. Cupos limitados; el valor se consulta en el restaurante. Alonso de Córdova 2467.',
  },
  {
    slug: 'pristino',
    title: 'Cena de Año Nuevo en Prístino',
    venue: 'Prístino, Vitacura',
    start: '2026-12-31',
    price: 89000,
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl: EL_MOSTRADOR_TABLES,
    description:
      'Aperitivo al aire libre y cocina chilena del chef Claudio Úbeda: locos, filete Wellington o salmón con jaiba. Menú infantil: $35.000. El Coihue 3807.',
  },
  {
    slug: 'rubaiyat',
    title: 'Año Nuevo a la carta en Rubaiyat',
    venue: 'Rubaiyat, Vitacura',
    start: '2026-12-31',
    categories: ['gastronomia'],
    source: SELECTED,
    sourceUrl: EL_MOSTRADOR_TABLES,
    description:
      'Carta especial de parrilla, Wagyu, centolla y langosta, con música en vivo. Se paga lo que se pide; el buffet de postres cuesta $25.000. Solo con reserva. Nueva Costanera 4031.',
  },
];

// Left out on purpose:
//   Open Candelaria (Huechuraba)            suspended by its organisers
//   PROYECTO X, Borro Cassette              the address is given only to buyers
//   Carloto                                 online sale already closed
//   AC Hotel dinner                         reservations sold out (Luna Bar is not)
//   Club Dominga                            the page found sells a sold-out stage
//   La Bolsa vs OUT (Cora)                  same rooms and night as ALTITUD 2027
//   Monticello                              an hour out of Santiago
//   DoubleTree, Piña Club, Bardot, others   no page of their own to link to
