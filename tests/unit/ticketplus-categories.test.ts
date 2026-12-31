import { beforeEach, describe, expect, it, vi } from 'vitest';

// What a Ticketplus listing ends up as, from its page to /conciertos.
//
// Each page below is the seller's own, cut down to what the adapter reads: the
// schema.org type, the line of shelves and the words that misled us. They were
// all on /conciertos on 25 December 2026, the plays and the films included.

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ venues: [] as Row[], shows: [] as Row[] }));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    theater: { findMany: async () => db.venues },
    show: { findMany: async () => db.shows },
    event: { findMany: async () => [] },
  },
}));
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache:
    (load: (...args: unknown[]) => Promise<unknown>) =>
    async (...args: unknown[]) =>
      JSON.parse(JSON.stringify(await load(...args))),
}));

import { searchListedShows } from '@/lib/data/shows';
import { gamCategories, ticketplusScraper } from '@/lib/scrapers';
import {
  ticketplusCategories,
  ticketplusShelves,
  ticketplusStatedCategory,
} from '@/lib/scrapers/ticketplusCategories';

type Listing = {
  title: string;
  venue: string;
  type?: 'Event' | 'MusicEvent' | 'TheaterEvent';
  shelves?: string;
  description?: string;
};

/** The Teatro a Mil festival's shelves, which its concerts and plays share. */
const teatroAMil = (hall: string, discipline: string) =>
  `Conciertos y Espectáculos-FESTIVALES-Teatros-Salas-${hall}-Disciplina-${discipline}` +
  '-TEATRO A MIL 2027-FITAM 2027-FITAM 2027-Programación Nacional';

const CASTING_LEAR: Listing = {
  title: 'CASTING LEAR',
  venue: 'Teatro Oriente',
  type: 'MusicEvent',
  shelves: teatroAMil('TEATRO ORIENTE', 'Teatro'),
  description: 'PLATEA BAJA GENERAL\nCASTING LEAR\nPaís: España\nDisciplina: Teatro',
};
const SIX: Listing = {
  title: 'SIX',
  venue: 'GAM',
  type: 'MusicEvent',
  shelves: teatroAMil('GAM', 'Danza'),
  description: 'PLATEA VIP\nSIX\nPaís: EE. UU\nDisciplina: Danza',
};
const HERMANAS: Listing = {
  title: 'HERMANAS',
  venue: 'GAM',
  type: 'MusicEvent',
  shelves: teatroAMil('GAM', 'Teatro'),
};
const AZUL: Listing = {
  title: 'AZUL',
  venue: 'Matucana 100',
  type: 'MusicEvent',
  shelves: teatroAMil('Matucana 100', 'Teatro'),
};
const CLAUSURA: Listing = {
  title: 'LA CLAUSURA DEL AMOR',
  venue: 'GAM',
  type: 'MusicEvent',
  shelves: teatroAMil('GAM', 'Teatro'),
};
const MEDICO: Listing = {
  title: 'El Medico a Palos',
  venue: 'Av. Jaime Guzmán E.#3300, Providencia',
  description:
    'EL MÉDICO A PALOS\nA partir de la comedia de Molière. A través del juego teatral, ' +
    'las máscaras y la música en vivo, el montaje recupera su carácter satírico.',
};
const RADIOHEAD: Listing = {
  title: 'RADIOHEAD: IN RAINBOWS - ORBITA SONORA',
  venue: 'Planetario Huechuraba',
  type: 'MusicEvent',
  shelves: 'Conciertos y Espectáculos',
  description: 'Órbita Sonora: Radiohead · In Rainbows\nHay música que nos transporta.',
};
const DE_LA_TIERRA: Listing = {
  title: 'DE LA TIERRA AL UNIVERSO',
  venue: 'Planetario Huechuraba',
  type: 'MusicEvent',
  shelves: 'Conciertos y Espectáculos',
  description: 'Un viaje más allá de lo que tus ojos pueden ver.',
};
const DUNA: Listing = {
  title: 'Duna: Parte Tres',
  venue: 'Sala Nemesio',
  description:
    'DUNA: PARTE TRES\nPaul Atreides debe enfrentar una conspiración orquestada por las ' +
    'Bene Gesserit.\nFICHA TÉCNICA\nTítulo Original: Dune: Part 3',
};
const BEHEMOTH: Listing = {
  title: '¡Behemoth!',
  venue: 'Sala Nemesio',
  description:
    'Un violonchelista vuelve a Los Ángeles cuando la música, el hilo conductor de su vida, ' +
    'lo llama.\nFICHA TÉCNICA\nTítulo original: Behemoth!\nMúsica: Michael Abels',
};
const COWARD: Listing = {
  title: 'Coward',
  venue: 'Sala Nemesio',
  description: 'COWARD\n1916. Pierre es un joven soldado.\nFICHA TÉCNICA\nTítulo original: Coward',
};

const NOT_CONCERTS: [Listing, string][] = [
  [CASTING_LEAR, 'obra-de-teatro'],
  [SIX, 'obra-de-teatro'],
  [HERMANAS, 'obra-de-teatro'],
  [AZUL, 'obra-de-teatro'],
  [CLAUSURA, 'obra-de-teatro'],
  [MEDICO, 'obra-de-teatro'],
  [RADIOHEAD, 'exposicion'],
  [DE_LA_TIERRA, 'exposicion'],
  [DUNA, 'cine'],
  [BEHEMOTH, 'cine'],
  [COWARD, 'cine'],
];

// Concerts in the same halls and on the same shelves as the plays above.
const CONCERTS: Listing[] = [
  {
    title: 'MC MILLARAY',
    venue: 'GAM',
    type: 'MusicEvent',
    shelves: teatroAMil('GAM', 'Tocatas Mil'),
    description: 'PLATEA GENERAL\nMC MILLARAY\nDisciplina: Música\nGénero: Rap, Hip Hop',
  },
  {
    title: 'THE JULIET LETTERS',
    venue: 'GAM',
    type: 'MusicEvent',
    shelves: teatroAMil('GAM', 'Tocatas Mil'),
    description: 'Disciplina: Música\nGénero: Concierto teatral',
  },
  {
    title: 'SAMSARA',
    venue: 'GAM',
    shelves: 'Santiago Off',
    description: 'FESTIVAL SANTIAGO OFF | DEVENIR\nSamsara es una banda chilena de rock alternativo.',
  },
  {
    title: 'CIUDAD BOHEMIA',
    venue: 'Teatro Oriente',
    type: 'MusicEvent',
    shelves: teatroAMil('TEATRO ORIENTE', 'Musica'),
  },
  {
    title: 'DE SALOON',
    venue: 'Teatro Ceina',
    type: 'MusicEvent',
    shelves: teatroAMil('Teatro CEINA', 'Tocatas Mil'),
  },
  {
    title: 'Concierto BERE',
    venue: 'TEATRO DEL PUENTE',
    description: 'BERE llega al Teatro del Puente con un concierto especial.',
  },
  {
    title: 'Ill Nino',
    venue: 'Teatro Cariola',
    type: 'MusicEvent',
    shelves: 'Conciertos y Espectáculos-Teatro Cariola',
    description: 'Ill Niño, San Diego 246, Santiago, Chile, 22/05/2027',
  },
  {
    title: 'Soprano&friendz',
    venue: 'MATUCANA 100',
    description: 'Una celebración al aire libre que reúne música, baile y amistad.',
  },
  {
    title: 'JAZZ CLUB 🎵 MIÉRCOLES 30 DICIEMBRE ★ Club Subterráneo',
    venue: 'Club Subterráneo',
    description: 'Una noche dedicada al jazz y la música en vivo.',
  },
  {
    // The hall is in the title, and "Empresarial" once made this a trade fair.
    title: 'Ano Nuevo 2027 | Kidd Voodoo + La Combo Tortuga | Parque Ciudad Empresarial',
    venue: 'Parque Ciudad Empresarial',
    type: 'MusicEvent',
    shelves: 'Conciertos y Espectáculos-FESTIVALES-Black Friday-Fiestas-FIESTAS AÑO NUEVO',
  },
  {
    // A foundation with a concert hall, not a charity event.
    title: 'Quinteto Astor Piazzolla',
    venue: 'Centro Cultural CA660 de la Fundación CorpArtes',
    shelves: 'Black Friday-BLACKFRIDAY20',
    description: 'Vive una experiencia musical única junto al Quinteto Astor Piazzolla.',
  },
];

const slugOf = (index: number) => `listing-${index}`;

function page(listing: Listing, slug: string): string {
  const event = {
    '@context': 'https://schema.org',
    '@type': listing.type ?? 'Event',
    name: listing.title,
    startDate: '2099-01-08T20:00:00-03:00',
    url: `https://ticketplus.cl/events/${slug}`,
    location: {
      '@type': 'Place',
      name: listing.venue,
      address: { '@type': 'PostalAddress', addressRegion: 'Región Metropolitana' },
    },
  };
  return `<html><head>
    ${listing.shelves ? `<meta property="og:product:category" content="${listing.shelves}">` : ''}
    <script type="application/ld+json">${JSON.stringify(event)}</script>
  </head><body>
    <div class="description-content">${(listing.description ?? '')
      .split('\n')
      .map((line) => `<p>${line}</p>`)
      .join('')}</div>
  </body></html>`;
}

/** Reads the listings the way the nightly scrape does, off a stubbed site. */
async function scrape(listings: Listing[]) {
  const pages = new Map(
    listings.map((listing, i) => [
      `https://ticketplus.cl/events/${slugOf(i)}`,
      page(listing, slugOf(i)),
    ])
  );
  const sitemap = `<urlset>${[...pages.keys()].map((u) => `<url><loc>${u}</loc></url>`).join('')}</urlset>`;
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const url = String(input);
    const body = url.endsWith('sitemap.xml') ? sitemap : pages.get(url);
    return new Response(body ?? '', { status: body ? 200 : 404 });
  });
  const shows = await ticketplusScraper.fetchShows({ website: 'https://ticketplus.cl' });
  vi.unstubAllGlobals();
  return new Map(shows.map((show) => [show.title, show]));
}

/** The scraped shows as runScrape stores them. */
function store(shows: Awaited<ReturnType<typeof scrape>>) {
  db.shows = [...shows.values()].map((show, i) => ({
    ...show,
    id: `show-${i}`,
    category: show.category ?? 'teatro',
    categories: show.categories ?? ['otros'],
    description: show.description ?? null,
    endsAt: show.endsAt ?? null,
    priceText: null,
    priceCents: null,
    currency: 'CLP',
    imageUrl: null,
    updatedAt: new Date('2026-12-25T06:00:00Z'),
    isActive: true,
    theaterId: 'ticketplus',
    theater: {
      name: 'Ticketplus Chile',
      slug: 'ticketplus-chile',
      categories: ['ticketera'],
      website: null,
      eventSources: [],
      city: 'Santiago',
    },
  }));
}

beforeEach(() => {
  db.shows = [];
  db.venues = [
    { name: 'Teatro Oriente', categories: ['teatro'] },
    { name: 'GAM', categories: ['centro-cultural', 'teatro'] },
    { name: 'Matucana 100', categories: ['centro-cultural'] },
    { name: 'Teatro Cariola', categories: ['teatro', 'sala-de-conciertos'] },
    { name: 'Club Subterráneo', categories: ['club', 'bar', 'sala-de-conciertos'] },
  ];
});

describe('a Ticketplus listing that is not a concert', () => {
  it.each(NOT_CONCERTS.map(([listing, kind]) => [listing.title, kind, listing] as const))(
    '%s is %s',
    async (title, kind, listing) => {
      const shows = await scrape([listing]);
      expect(shows.get(title)?.categories).toEqual([kind]);
    }
  );

  it('is not listed among the concerts, and is listed under its own kind', async () => {
    store(await scrape([...NOT_CONCERTS.map(([listing]) => listing), ...CONCERTS]));

    const concerts = (await searchListedShows({ category: 'concierto' })).map((s) => s.title);
    expect(concerts.sort()).toEqual(CONCERTS.map((listing) => listing.title).sort());

    for (const kind of ['obra-de-teatro', 'cine', 'exposicion'] as const) {
      const titles = (await searchListedShows({ category: kind })).map((s) => s.title);
      for (const [listing, expected] of NOT_CONCERTS) {
        if (expected === kind) expect(titles).toContain(listing.title);
      }
    }
  });

  it('does not pass "concierto" on to the next film in the hall', async () => {
    // Nothing in this one says what it is, so the hall's other listings answer.
    const silent: Listing = { title: 'Realmente amor', venue: 'Sala Nemesio' };
    const shows = await scrape([DUNA, BEHEMOTH, silent]);
    expect(shows.get('Realmente amor')?.categories).toEqual(['cine']);
  });
});

describe('a Ticketplus concert', () => {
  it.each(CONCERTS.map((listing) => [listing.title, listing] as const))(
    '%s stays one',
    async (title, listing) => {
      const shows = await scrape([listing]);
      expect(shows.get(title)?.categories).toContain('concierto');
    }
  );
});

describe('ticketplusCategories', () => {
  const kindOf = (listing: Listing & { venueCategories?: string[] }) =>
    ticketplusCategories({
      ...listing,
      shelves: listing.shelves
        ? ticketplusShelves(`<meta property="og:product:category" content="${listing.shelves}">`)
        : null,
    });

  it('believes the discipline over a musical word in the title', () => {
    for (const [title, discipline] of [
      ['EL BESO DE ROCK HUDSON', 'Teatro'],
      ['SILLAS MUSICALES', 'Danza'],
    ]) {
      expect(kindOf({ title, venue: 'GAM', shelves: teatroAMil('GAM', discipline) })).toEqual([
        'obra-de-teatro',
      ]);
    }
  });

  it('does not take a pass for every discipline for one of them', () => {
    const shelves = `${teatroAMil('GAM', 'Teatro')}-Disciplina-Danza-Disciplina-Tocatas Mil`;
    expect(kindOf({ title: 'REGALA FESTIVAL 2027', venue: 'Fundación Teatro a Mil', shelves })).toEqual(
      ['festival']
    );
  });

  it('files a club’s parties as parties although the club also has bands', () => {
    const club = { venue: 'Club Subterráneo', venueCategories: ['club', 'bar', 'sala-de-conciertos'] };
    expect(kindOf({ ...club, title: 'WEEKND', shelves: 'Fiestas-Fiestas-Discoteca-CLUB SUBTERRANEO' })).toEqual([
      'fiesta-y-vida-nocturna',
    ]);
    expect(kindOf({ ...club, title: 'RUMBA Full Ultrabailable ★ JUEVES 07 ENERO' })).toEqual([
      'fiesta-y-vida-nocturna',
    ]);
    expect(kindOf({ ...club, title: 'MARTES SE SALE! ★ MARTES 29 DICIEMBRE ★ (+21)' })).toEqual([
      'fiesta-y-vida-nocturna',
    ]);
  });

  it('files stand-up on the "conciertos y espectáculos" shelf as comedy', () => {
    expect(
      kindOf({
        title: 'Show de Stand up-Monologos de humor',
        venue: 'TEATRO CACHAFAZ',
        shelves: 'Conciertos y Espectáculos-Red Salas de Teatro',
      })
    ).toEqual(['comedia']);
  });

  it('keeps a play in a theatre a play whatever its blurb is sold on', () => {
    for (const description of [
      'FESTIVAL SANTIAGO OFF 2027 | DEVENIR\nLa vida de cuatro mujeres.',
      'Una historia familiar entre el humor negro y la música.',
    ]) {
      expect(
        kindOf({ title: 'CORNISA', venue: 'TEATRO DEL PUENTE', description, venueCategories: ['teatro'] })
      ).toEqual(['obra-de-teatro']);
    }
  });

  it('says nothing when nothing in the listing does', () => {
    expect(kindOf({ title: 'Realmente amor', venue: 'Sala Nemesio' })).toEqual([]);
  });
});

describe('ticketplusStatedCategory, on a row already stored', () => {
  // prisma/recategorize-shows.ts has the text and not the shelves.
  it('reads the discipline, the credits and the title', () => {
    expect(ticketplusStatedCategory({ ...CASTING_LEAR, shelves: null })).toBe('obra-de-teatro');
    expect(ticketplusStatedCategory(COWARD)).toBe('cine');
    expect(ticketplusStatedCategory({ title: 'Silksong: En concierto' })).toBe('concierto');
  });

  it('is null for a row that does not say, so its stored kind is kept', () => {
    expect(ticketplusStatedCategory({ title: 'HERMANAS', venue: 'GAM' })).toBeNull();
  });
});

// GAM's own site, where the same two titles come with the section they are in.
describe('gamCategories', () => {
  it('does not make a play or a dance piece a concert for a word in its title', () => {
    expect(gamCategories('Teatro', 'El beso de Rock Hudson: FITAM 2027')).toEqual(['obra-de-teatro']);
    expect(gamCategories('Danza', 'Sillas musicales: FITAM 2027')).toEqual(['obra-de-teatro']);
  });

  it('keeps what is in the music section, and what is called a concert in any other', () => {
    expect(gamCategories('Música', 'Vox Sambou: FITAM 2027')).toEqual(['concierto']);
    expect(gamCategories('Actividad', 'Niña Alien en concierto')).toEqual(['concierto']);
    expect(gamCategories('Ópera', 'Gala lírica: concierto de Navidad')).toContain('concierto');
  });
});
