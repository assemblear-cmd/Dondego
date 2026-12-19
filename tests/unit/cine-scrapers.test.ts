// The cinema category showed two films a day because no cinema's own programme
// was being read. Each block below pins the one thing about a source that makes
// it readable — and the two decisions that keep the category usable once it is:
// a multiplex is one row per film per day, and a film festival is filed as film.

import { describe, expect, it } from 'vitest';
import {
  biografoShows,
  biografoWeek,
  nearbyDate,
  nemesioFilms,
  nemesioShowsFromPage,
  normandieShows,
  salaKShows,
  salaKTitle,
} from '@/lib/scrapers/cineArte';
import { cinemarkInstant, cinemarkShows, cinemarkTitle } from '@/lib/scrapers/cinemark';
import { santiagoTime } from '@/lib/scrapers/dates';
import { eventCategoriesFrom, normalizeEventCategories } from '@/lib/taxonomy';

// Friday 18 December 2026, 10:00 in Santiago.
const NOW = santiagoTime(2026, 11, 18, 10, 0).getTime();

// ---- Cinemark ----------------------------------------------------------------

describe('cinemarkTitle', () => {
  it('lowers a shouted title without flattening what is meant to be capitals', () => {
    expect(cinemarkTitle('AVENGERS: DOOMSDAY')).toBe('Avengers: Doomsday');
    expect(cinemarkTitle('EL SEÑOR DE LOS ANILLOS: EL RETORNO DEL REY')).toBe(
      'El Señor de los Anillos: El Retorno del Rey'
    );
    expect(cinemarkTitle("BTS WORLD TOUR 'ARIRANG' IN JAKARTA")).toBe(
      "BTS World Tour 'Arirang' in Jakarta"
    );
    expect(cinemarkTitle('ROCKY II 4K')).toBe('Rocky II 4K');
    expect(cinemarkTitle('SPIDER-MAN: UN NUEVO DÍA')).toBe('Spider-Man: Un Nuevo Día');
    expect(cinemarkTitle('EL GATO CON SOMBRERO')).toBe('El Gato con Sombrero');
  });

  it('leaves a title that was never shouted alone', () => {
    expect(cinemarkTitle('Duna: Parte Tres')).toBe('Duna: Parte Tres');
  });
});

describe('cinemarkInstant', () => {
  it('reads the stamp as Santiago wall clock, whatever its Z claims', () => {
    // 20:00 on the page is 20:00 in Santiago (UTC−3 in December), not 17:00.
    expect(cinemarkInstant('2026-12-18T20:00:00.000Z')?.toISOString()).toBe(
      '2026-12-18T23:00:00.000Z'
    );
  });
});

describe('cinemarkShows', () => {
  const theaters = [
    { id: 512, name: 'Cinemark Alto Las Condes', city: 'Santiago', address: 'Av. Kennedy 9001' },
    { id: 2300, name: 'Cinemark Portal Ñuñoa', city: 'Santiago', address: null },
  ];
  const movies = [
    {
      corporateId: '109358',
      slug: 'avengers-doomsday',
      title: 'AVENGERS: DOOMSDAY',
      runTime: 150,
      posterUrl: 'https://cdn.cinemark.cl/content/posters/HO1.jpg',
      rating: 'MA14',
    },
  ];
  const session = (theaterId: string, at: string, day: string, format = '2D', lang = 'Subtitulada') => ({
    corporateId: '109358',
    movieName: 'AVENGERS: DOOMSDAY',
    theaterId,
    sessionDateTime: `${at}:00.000Z`,
    sessionDisplayDate: day,
    sessionFormat: format,
    language: { name: lang },
  });

  const shows = cinemarkShows(
    theaters,
    movies,
    [
      session('512', '2026-12-18T09:00', '2026-12-18'), // already started
      session('512', '2026-12-18T20:00', '2026-12-18'),
      session('2300', '2026-12-18T15:30', '2026-12-18', '3D', 'Doblada'),
      session('512', '2026-12-19T00:10', '2026-12-18'), // late session of the 18th
      session('512', '2026-12-19T12:00', '2026-12-19'),
      session('999', '2026-12-19T12:00', '2026-12-19'), // a cinema outside Santiago
    ],
    NOW
  );

  it('stores one row per film per programme day, not one per session', () => {
    expect(shows.map((s) => s.externalId)).toEqual([
      'cinemark:109358:2026-12-18',
      'cinemark:109358:2026-12-19',
    ]);
  });

  it('runs the day from the first session still to come through the last', () => {
    const friday = shows[0];
    expect(friday.startsAt?.toISOString()).toBe('2026-12-18T18:30:00.000Z'); // 15:30
    // The 00:10 session is filed under the evening it belongs to — and the
    // row stops at midnight, so it is not listed again under Saturday.
    expect(friday.endsAt?.toISOString()).toBe('2026-12-19T02:59:00.000Z');
    expect(shows[1].endsAt).toBeNull();
  });

  it('carries the timetable, cinema by cinema, and files the row as cinema', () => {
    const friday = shows[0];
    expect(friday.title).toBe('Avengers: Doomsday');
    expect(friday.venue).toBe('Cinemark · 2 cines en Santiago');
    expect(friday.description).toContain('viernes 18 de diciembre');
    expect(friday.description).toContain('Cinemark Alto Las Condes — Av. Kennedy 9001\n2D Subtitulada: 20:00 · 00:10');
    expect(friday.description).toContain('Cinemark Portal Ñuñoa\n3D Doblada: 15:30');
    expect(friday.description).toContain('150 min · Mayores de 14 años');
    expect(friday.categories).toEqual(['cine']);
    expect(friday.sourceUrl).toBe('https://www.cinemark.cl/pelicula/avengers-doomsday');
    expect(shows[1].venue).toBe('Cinemark Alto Las Condes');
  });
});

// ---- Cine Arte Normandie -----------------------------------------------------

describe('nearbyDate', () => {
  it('finds the month a bare "Jueves 24" belongs to', () => {
    expect(nearbyDate('Jueves', 24, NOW)).toEqual({ year: 2026, month: 11, day: 24 });
    expect(nearbyDate('Sábado', 2, NOW)).toEqual({ year: 2027, month: 0, day: 2 });
  });

  it('refuses a heading whose weekday does not fit any nearby date', () => {
    // The 24th is a Thursday; a grid saying "Lunes 24" is last month's page.
    expect(nearbyDate('Lunes', 24, NOW)).toBeNull();
  });
});

describe('normandieShows', () => {
  const html = `
    <section class="titulocartelera"><h4>Cartelera del 17 al 23 de diciembre</h4></section>
    <section class="viernes"> <h5>Viernes 18</h5> <hr> 09:00 hrs.<br>
      <strong><a href="https://www.flow.cl/btn.php?token=a">Ya empezó</a></strong>
      <hr> 19:45 hrs.<br> <strong><a href="https://www.flow.cl/btn.php?token=b">Mi pobre angelito</a></strong> (doblada)
    </section>
    <section class="lunes"> <h5>Lunes 21</h5> <hr> 15:00 hrs.<br> Alex Doll presenta:<br>
      <strong><a href="https://www.flow.cl/btn.php?token=c">Sorpresa</a></strong>
    </section>
    <section class="jueves"> <h5>Jueves 24</h5> <hr> <strong>Cerrado: ¡FELIZ NAVIDAD!</strong> </section>
    <section class="sabado"> <h5><a href="https://normandie.cl/pronto/">&gt;&gt;PRONTO</a></h5> <hr> </section>`;
  const shows = normandieShows(html, NOW);

  it('reads each screening with its hour, and skips what is not one', () => {
    expect(shows.map((s) => [s.title, s.startsAt?.toISOString()])).toEqual([
      ['Mi pobre angelito (doblada)', '2026-12-18T22:45:00.000Z'],
      ['Alex Doll presenta: Sorpresa', '2026-12-21T18:00:00.000Z'],
    ]);
  });

  it('identifies a screening by its slot, and links the programme page', () => {
    expect(shows[0].externalId).toBe('normandie:2026-12-18T1945');
    expect(shows[0].sourceUrl).toBe('https://normandie.cl/cartelera/');
    expect(shows[0].categories).toEqual(['cine']);
  });
});

// ---- El Biógrafo -------------------------------------------------------------

describe('biografoWeek', () => {
  it('reads the week badge as printed, stray dash included', () => {
    const days = biografoWeek('del 17 al – 23 de Diciembre · 2026', NOW);
    expect(days).toHaveLength(7);
    expect(days[0]).toEqual({ year: 2026, month: 11, day: 17 });
    expect(days[6]).toEqual({ year: 2026, month: 11, day: 23 });
  });

  it('puts the start of a week that straddles a month end in the month before', () => {
    const days = biografoWeek('del 28 al 3 de Septiembre · 2026', NOW);
    expect(days[0]).toEqual({ year: 2026, month: 7, day: 28 });
    expect(days).toHaveLength(7);
  });
});

describe('biografoShows', () => {
  const html = `
    <div class="week-badge"> del 17 al – 23 de Diciembre · 2026 </div>
    <div class="movies-grid">
    <div class="movie-card"> <img src="https://elbiografo.cl/wp-content/uploads/caballo.jpg" alt="x" class="poster-img" />
      <div class="movie-time">&#9654; 15:30 hrs</div> <h3 class="movie-title">Caballo Salvaje Nueve</h3>
      <span class="movie-version">Subtitulada</span>
      <p>Poco antes del golpe de Estado.</p> <p class="movie-meta-bar">2026 · 118 min · Reino Unido</p>
    </div></div>`;
  const shows = biografoShows(html, NOW);

  it('lists the film once for every day of the week still to come', () => {
    // The 17th has gone; the 18th at 15:30 has not.
    expect(shows).toHaveLength(6);
    expect(shows[0].startsAt?.toISOString()).toBe('2026-12-18T18:30:00.000Z');
    expect(shows[0].externalId).toBe('biografo:2026-12-18T1530');
  });

  it('keeps the synopsis, the poster and a link that is the listing’s own', () => {
    expect(shows[0].title).toBe('Caballo Salvaje Nueve');
    expect(shows[0].description).toBe(
      'Poco antes del golpe de Estado.\n\n2026 · 118 min · Reino Unido · Subtitulada'
    );
    expect(shows[0].imageUrl).toBe('https://elbiografo.cl/wp-content/uploads/caballo.jpg');
    expect(shows[0].sourceUrl).toBe('https://elbiografo.cl/?pelicula=caballo-salvaje-nueve#cartelera');
  });
});

// ---- Sala Nemesio ------------------------------------------------------------

describe('nemesioFilms', () => {
  it('collects each film page once, with the synopsis printed beside it', () => {
    const html = `
      <div data-href="https://salanemesio.cl/pelicula/realmente-amor/">
        <p class="movie-synopsis" id="movieSynopsis"> Esta Navidad&#8230; </p></div>
      <div data-href="https://salanemesio.cl/pelicula/realmente-amor/"></div>
      <div data-href="https://salanemesio.cl/pelicula/construkto"></div>`;
    expect(nemesioFilms(html)).toEqual([
      { url: 'https://salanemesio.cl/pelicula/realmente-amor/', synopsis: 'Esta Navidad…' },
      { url: 'https://salanemesio.cl/pelicula/construkto/', synopsis: null },
    ]);
  });
});

describe('nemesioShowsFromPage', () => {
  const html = `
    <meta property="og:title" content="Realmente Amor | Sala Nemesio" />
    <meta property="og:image" content="https://salanemesio.cl/wp-content/uploads/amor.jpg" />
    <div class="day-item active" data-day="18" data-date="18/12/2026"><div class="day-number">18</div></div>
    <div class="times-row" id="timesRow">
      <div data-date="18/12/2026">
        <a href="https://ticketplus.cl/events/realmente-amor"><span class="time-badge">
          <span class="time-badge-hora">15:00</span> <span class="time-badge-small">Subtitulada</span></span></a>
        <a href="https://ticketplus.cl/events/realmente-amor"><span class="time-badge">
          <span class="time-badge-hora">20:30</span> <span class="time-badge-small">Subtitulada</span></span></a>
      </div>
      <div data-date="22/12/2026">
        <a href="https://ticketplus.cl/events/realmente-amor"><span class="time-badge">
          <span class="time-badge-hora">15:00</span></span></a>
      </div>
    </div>`;
  const url = 'https://salanemesio.cl/pelicula/realmente-amor/';
  const shows = nemesioShowsFromPage(html, url, 'Sinopsis.', NOW);

  it('gives each day the film plays its own row, with the hours it plays at', () => {
    expect(shows.map((s) => [s.externalId, s.startsAt?.toISOString(), s.endsAt?.toISOString()])).toEqual([
      [`${url}#2026-12-18`, '2026-12-18T18:00:00.000Z', '2026-12-18T23:30:00.000Z'],
      [`${url}#2026-12-22`, '2026-12-22T18:00:00.000Z', undefined],
    ]);
    expect(shows[0].description).toBe('Sinopsis.\n\nFunciones: 15:00 Subtitulada · 20:30 Subtitulada');
  });

  it('names the film, not the site', () => {
    expect(shows[0].title).toBe('Realmente Amor');
    expect(shows[0].sourceUrl).toBe(url);
  });
});

// ---- Sala K ------------------------------------------------------------------

describe('salaKTitle', () => {
  it('drops the venue the calendar prefixes to every film', () => {
    expect(salaKTitle('Sala K / U. Mayor | Natural Born Killers')).toBe('Natural Born Killers');
    expect(salaKTitle('Cineclub | El nuevo canon')).toBe('Cineclub: El nuevo canon');
    expect(salaKTitle('Minotauro')).toBe('Minotauro');
  });
});

describe('salaKShows', () => {
  it('reads start_date as the venue’s own clock and "Pagado" as no price', () => {
    const shows = salaKShows(
      [
        { url: 'https://salak.cl/evento/minotauro/', title: 'Sala K / U. Mayor | Minotauro', start_date: '2026-12-19 19:30:00', cost: 'Pagado' },
        { url: 'https://salak.cl/evento/cineclub/', title: 'Cineclub | Pasolini', start_date: '2026-12-19 10:30:00', cost: 'GRATIS' },
        { url: 'https://salak.cl/evento/ayer/', title: 'Ayer', start_date: '2026-12-17 19:30:00', cost: 'Pagado' },
      ],
      NOW
    );
    expect(shows.map((s) => [s.title, s.startsAt?.toISOString(), s.priceCents])).toEqual([
      ['Minotauro', '2026-12-19T22:30:00.000Z', null],
      ['Cineclub: Pasolini', '2026-12-19T13:30:00.000Z', 0],
    ]);
  });
});

// ---- A film festival is cinema -------------------------------------------------

describe('film festivals', () => {
  it('are filed under cinema first, and stay festivals too', () => {
    expect(normalizeEventCategories('FESTIVAL DE CINE LAS CONDES 2027')).toEqual(['cine', 'festival']);
    expect(
      eventCategoriesFrom({ title: 'Festival Internacional de Documentales', schemaTypes: ['Festival'] })
    ).toEqual(['cine', 'festival']);
  });

  it('leaves every other festival where it was', () => {
    expect(normalizeEventCategories('Festival Internacional de la Guitarra')[0]).toBe('festival');
  });
});
