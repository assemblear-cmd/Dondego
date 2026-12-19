// A film's page answers for every cinema showing it: the rows the scrapers
// stored — one per chain per day, one per screening at a small house — are
// folded back into day → cinema → sessions. These pin the folding.

import { describe, expect, it } from 'vitest';
import {
  filmDays,
  filmKey,
  hasMappableCinema,
  programmeDay,
  readScreenings,
  safeHttpUrl,
  type FilmRow,
} from '@/lib/film';
import { cinemarkShows } from '@/lib/scrapers/cinemark';
import { santiagoTime } from '@/lib/scrapers/dates';

// Friday 18 December 2026, 10:00 in Santiago.
const NOW = santiagoTime(2026, 11, 18, 10, 0).getTime();
const at = (day: number, hour: number, minute = 0) =>
  santiagoTime(2026, 11, day, hour, minute).getTime();

describe('filmKey', () => {
  it('gives two cinemas spelling of one film the same key', () => {
    expect(filmKey('AVATAR: FUEGO Y CENIZAS (DOB) 3D')).toBe(filmKey('Avatar: Fuego y Cenizas'));
    expect(filmKey('Duna: Parte Tres')).toBe(filmKey('DUNA: PARTE 3'));
    expect(filmKey('Rocky II')).toBe(filmKey('Rocky 2'));
    expect(filmKey('Zootopia 2 - Subtitulada')).toBe('zootopia-2');
  });

  it('keeps different films apart', () => {
    expect(filmKey('Avatar')).not.toBe(filmKey('Avatar: Fuego y Cenizas'));
    expect(filmKey('¡¿?!')).toBe('');
  });
});

describe('readScreenings', () => {
  it('drops what it cannot vouch for instead of rendering it', () => {
    const read = readScreenings({
      cinemas: {
        a: { name: 'Cine A', lat: '-33.4', lng: '-70.6', url: 'javascript:alert(1)' },
        b: { address: 'no name' },
      },
      sessions: [
        { c: 'a', t: at(18, 20), f: '2D', u: 'https://cine.example/s/1' },
        { c: 'a', t: 'tonight' },
        { c: 'b', t: at(18, 21) },
        { c: 'missing', t: at(18, 22) },
      ],
    });
    expect(read?.cinemas).toEqual({
      a: { name: 'Cine A', chain: null, address: null, comuna: null, lat: -33.4, lng: -70.6, url: null },
    });
    expect(read?.sessions).toEqual([{ c: 'a', t: at(18, 20), f: '2D', u: 'https://cine.example/s/1' }]);
  });

  it('is null for anything that is not a timetable', () => {
    expect(readScreenings(null)).toBeNull();
    expect(readScreenings([])).toBeNull();
    expect(readScreenings({ cinemas: {}, sessions: [] })).toBeNull();
  });

  it('only ever hands on http(s) links', () => {
    expect(safeHttpUrl('https://cine.example/x')).toBe('https://cine.example/x');
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpUrl('data:text/html,x')).toBeNull();
    expect(safeHttpUrl('/relative')).toBeNull();
  });
});

describe('programmeDay', () => {
  it('files a session after midnight under the evening before', () => {
    expect(programmeDay(at(19, 0, 10))).toEqual({ day: '2026-12-18', time: '00:10' });
    expect(programmeDay(at(19, 11, 30))).toEqual({ day: '2026-12-19', time: '11:30' });
  });
});

const chain = { name: 'Cinemark Chile', slug: 'cinemark-chile', categories: ['cine'] };

function chainRow(day: number): FilmRow {
  return {
    id: `chain-${day}`,
    title: 'Duna: Parte 3',
    startsAt: new Date(at(day, 13)),
    sourceUrl: 'https://www.cinemark.cl/pelicula/duna-parte-3',
    venue: 'Cinemark · 2 cines en Santiago',
    theater: chain,
    screenings: {
      cinemas: {
        'cinemark:512': { name: 'Cinemark Alto Las Condes', chain: 'Cinemark', lat: -33.39, lng: -70.54 },
        'cinemark:511': { name: 'Cinemark Mallplaza Vespucio', chain: 'Cinemark', lat: -33.51, lng: -70.59 },
      },
      sessions: [
        { c: 'cinemark:512', t: at(day, 20), f: '2D Subtitulada' },
        { c: 'cinemark:512', t: at(day, 13), f: '2D Doblada' },
        { c: 'cinemark:511', t: at(day, 17, 30), f: '2D Doblada' },
        { c: 'cinemark:512', t: at(day + 1, 0, 10), f: '2D Subtitulada' },
      ],
    },
  };
}

/** A single-screen house: the row is the screening. */
const houseRow: FilmRow = {
  id: 'house',
  title: 'Duna: Parte Tres',
  startsAt: new Date(at(18, 19)),
  sourceUrl: 'https://normandie.cl/cartelera/',
  venue: 'Cine Arte Normandie',
  theater: {
    name: 'Cine Arte Normandie',
    slug: 'cine-arte-normandie',
    website: 'https://normandie.cl/',
    categories: ['cine', 'centro-cultural'],
  },
  screenings: null,
};

describe('filmDays', () => {
  const days = filmDays([chainRow(18), chainRow(19), houseRow], NOW);

  it('folds every row of the film into its days, in order', () => {
    expect(days.map((d) => d.day)).toEqual(['2026-12-18', '2026-12-19']);
    expect(days[0].cinemas.map((c) => c.name)).toEqual([
      'Cinemark Alto Las Condes',
      'Cinemark Mallplaza Vespucio',
      'Cine Arte Normandie',
    ]);
  });

  it('lists a cinema’s sessions by the clock, the small hours last', () => {
    expect(days[0].cinemas[0].sessions.map((s) => s.time)).toEqual(['13:00', '20:00', '00:10']);
  });

  it('sells a session from the film’s page when it has no address of its own', () => {
    expect(days[0].cinemas[0].sessions[0].url).toBe('https://www.cinemark.cl/pelicula/duna-parte-3');
  });

  it('puts a house the source gave no coordinates for on the map from the registry', () => {
    const house = days[0].cinemas[2];
    expect(house.key).toBe('cine-arte-normandie');
    expect(house.lat).toBeCloseTo(-33.447, 2);
    expect(house.address).toBe('Tarapacá 1181');
    expect(house.sessions).toEqual([
      { at: at(18, 19), time: '19:00', format: null, url: 'https://normandie.cl/cartelera/' },
    ]);
  });

  it('leaves out what has already started', () => {
    const evening = filmDays([chainRow(18), houseRow], at(18, 19, 30));
    expect(evening[0].cinemas.map((c) => c.name)).toEqual(['Cinemark Alto Las Condes']);
    expect(evening[0].cinemas[0].sessions.map((s) => s.time)).toEqual(['20:00', '00:10']);
  });

  it('keeps a session listed twice once', () => {
    const twice = filmDays([chainRow(18), chainRow(18)], NOW);
    expect(twice[0].cinemas[0].sessions).toHaveLength(3);
  });

  it('knows when there is nothing to draw', () => {
    expect(hasMappableCinema(days)).toBe(true);
    const unknown: FilmRow = {
      ...houseRow,
      venue: 'Sala Desconocida',
      theater: { name: 'Ticketera', slug: 'ticketera', categories: ['ticketera'] },
    };
    expect(hasMappableCinema(filmDays([unknown], NOW))).toBe(false);
    expect(hasMappableCinema([])).toBe(false);
  });
});

describe('cinemarkShows screenings', () => {
  it('stores each session with the cinema’s coordinates for the map', () => {
    const [show] = cinemarkShows(
      [
        {
          id: 512,
          name: 'Cinemark Alto Las Condes',
          slug: 'cinemark-alto-las-condes',
          city: 'Santiago',
          address: 'Avenida Kennedy 9001, Las Condes',
          latitude: '-33.3906',
          longitude: '-70.5466',
        },
      ],
      [{ corporateId: '1', slug: 'duna-parte-3', title: 'DUNA: PARTE 3' }],
      [
        {
          corporateId: '1',
          movieName: 'DUNA: PARTE 3',
          theaterId: '512',
          sessionDateTime: '2026-12-18T20:00:00.000Z',
          sessionDisplayDate: '2026-12-18',
          sessionFormat: '2D',
          language: { name: 'Subtitulada' },
        },
      ],
      NOW
    );
    expect(show.screenings).toEqual({
      cinemas: {
        'cinemark:512': {
          name: 'Cinemark Alto Las Condes',
          chain: 'Cinemark',
          address: 'Avenida Kennedy 9001, Las Condes',
          lat: -33.3906,
          lng: -70.5466,
          url: 'https://www.cinemark.cl/cartelera/cinemark-alto-las-condes',
        },
      },
      sessions: [{ c: 'cinemark:512', t: at(18, 20), f: '2D Subtitulada' }],
    });
    expect(readScreenings(show.screenings)?.sessions).toHaveLength(1);
  });
});

// ---- Vamos al Cine ------------------------------------------------------------

import { vamosSessions, vamosShows } from '@/lib/scrapers/vamosAlCine';

// The directory's day page, cut down to what the adapter reads.
const pill = (time: string, href: string) =>
  `<a href="${href}" title="x" class="time-pill time-pill--link" data-time="${time}" x-show="matchesShowtime({&#34;time&#34;:&#34;${time}&#34;})" target="_blank"> ${time} </a>`;
const movie = (slug: string, title: string, label: string, pills: string) =>
  `<div class="movie-block" x-show="y"> <a href="/pelicula/${slug}/" class="movie-poster-link"> <img src="https://img.example/${slug}.jpg" alt="${title}" class="movie-poster"> </a> <div class="movie-info"> <h3 class="movie-title" data-a> <a href="/pelicula/${slug}/" data-a>${title}</a> <span class="rating">14</span> <span class="duration" data-a>150 min</span> </h3> <div class="format-group" x-show="z"> <p class="format-label" data-a>${label}</p> <div class="time-pills"> ${pills} </div> </div> </div> </div>`;
const cinema = (slug: string, name: string, movies: string) =>
  `<section class="cinema-block" x-show="x"> <h2 class="cinema-name"> <a href="/cine/${slug}/" data-a>${name}</a> <span class="commune">Colina</span> </h2> ${movies} </section>`;

const CP = 'https://cinepolis.com/cl/horarios?cinema=cinepolis-la-reina&#38;movie=duna';
const PAGE = [
  cinema('cinemark-alto-las-condes', 'Cinemark Alto Las Condes', movie('duna-parte-tres', 'Duna: Parte Tres', '2D — SUB', pill('20:00', 'https://www.cinemark.cl/x'))),
  cinema('cinepolis-la-reina', 'Cinepolis La Reina', movie('duna-parte-tres', 'Duna: Parte Tres', '2D SP — SUB', pill('13:00', CP) + pill('21:30', CP))),
  cinema('cinepolis-plaza-egana-premium', 'Cinepolis Plaza Egaña Premium', movie('duna-parte-tres', 'Duna: Parte Tres', '2D — SUB', pill('19:00', CP))),
  cinema('muvix-muvix-la-fabrica', 'Muvix Muvix La Fabrica', movie('oldboy', 'Oldboy', '2D', pill('09:00', 'https://muvix.example/oldboy'))),
].join('');

describe('vamosSessions', () => {
  const sessions = vamosSessions(PAGE, '2026-12-18');

  it('reads every session of the chains that cannot be read at home', () => {
    expect(sessions.map((s) => [s.cinema, s.format, s.at.getTime()])).toEqual([
      ['cinepolis-la-reina', '2D SP SUB', at(18, 13)],
      ['cinepolis-la-reina', '2D SP SUB', at(18, 21, 30)],
      ['cinepolis-plaza-egana', 'Premium · 2D SUB', at(18, 19)],
      ['muvix-muvix-la-fabrica', '2D', at(18, 9)],
    ]);
  });

  it('leaves Cinemark to its own adapter', () => {
    expect(sessions.some((s) => /cinemark/i.test(s.cinema))).toBe(false);
  });

  it('names a cinema properly and sends the reader to the chain', () => {
    expect(sessions[0].cinemaName).toBe('Cinépolis La Reina');
    expect(sessions[0].chain).toBe('Cinépolis');
    expect(sessions[3].cinemaName).toBe('Muvix La Fabrica');
    expect(sessions[0].url).toBe('https://cinepolis.com/cl/horarios?cinema=cinepolis-la-reina&movie=duna');
  });
});

describe('vamosShows', () => {
  const shows = vamosShows(vamosSessions(PAGE, '2026-12-18'), NOW);

  it('stores a film on a day, without what has already started', () => {
    expect(shows.map((s) => s.title)).toEqual(['Duna: Parte Tres']);
    const [duna] = shows;
    expect(duna.externalId).toBe('vamosalcine:duna-parte-3:2026-12-18');
    expect(duna.startsAt?.getTime()).toBe(at(18, 13));
    expect(duna.endsAt?.getTime()).toBe(at(18, 21, 30));
    expect(duna.venue).toBeNull();
    expect(duna.categories).toEqual(['cine']);
  });

  it('joins the film’s map beside the cinemas read directly', () => {
    const [duna] = shows;
    const days = filmDays(
      [
        chainRow(18),
        {
          id: 'directory',
          title: duna.title,
          startsAt: duna.startsAt!,
          sourceUrl: duna.sourceUrl!,
          venue: duna.venue ?? null,
          screenings: duna.screenings,
          theater: { name: 'Vamos al Cine', slug: 'vamos-al-cine', categories: ['plataforma-cultural'] },
        },
      ],
      NOW
    );
    const names = days[0].cinemas.map((c) => c.name);
    expect(names).toEqual([
      'Cinemark Alto Las Condes',
      'Cinemark Mallplaza Vespucio',
      'Cinépolis La Reina',
      'Cinépolis Plaza Egaña',
    ]);
    const reina = days[0].cinemas[2];
    expect(reina.comuna).toBe('La Reina');
    expect(reina.lat).toBeCloseTo(-33.4475, 3);
    expect(reina.sessions[0].url).toContain('cinepolis.com/cl/horarios');
  });
});

// ---- One tile per film ----------------------------------------------------------

import { oneTilePerFilm } from '@/lib/film';

describe('oneTilePerFilm', () => {
  const row = (id: string, slug: string, film: string | null, day: number, hour: number) => ({
    id,
    filmKey: film,
    startsAt: new Date(at(day, hour)),
    theater: { slug },
  });
  const rows = [
    row('directory-18', 'vamos-al-cine', 'duna-parte-3', 18, 11),
    row('concert', 'puntoticket', null, 18, 12),
    row('cinemark-18', 'cinemark-chile', 'duna-parte-3', 18, 13),
    row('normandie', 'cine-arte-normandie', 'duna-parte-3', 18, 19),
    row('directory-only', 'vamos-al-cine', 'oldboy', 18, 20),
    row('directory-19', 'vamos-al-cine', 'duna-parte-3', 19, 11),
    row('cinemark-19', 'cinemark-chile', 'duna-parte-3', 19, 13),
  ];

  it('keeps the chain read directly and drops the directory’s copy of the same day', () => {
    expect(oneTilePerFilm(rows).map((r) => r.id)).toEqual([
      'concert',
      'cinemark-18',
      'normandie',
      'directory-only',
      'cinemark-19',
    ]);
  });

  it('files a session after midnight with the evening it belongs to', () => {
    const late = [
      row('cinemark-late', 'cinemark-chile', 'duna-parte-3', 19, 0),
      row('directory-18', 'vamos-al-cine', 'duna-parte-3', 18, 22),
    ];
    expect(oneTilePerFilm(late).map((r) => r.id)).toEqual(['cinemark-late']);
  });
});
