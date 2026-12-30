import {
  isSantiagoMidnight,
  parseSpanishDateRange,
  santiagoParts,
  santiagoTime,
  withSantiagoTime,
} from '@/lib/scrapers/dates';
import { formatWhen } from '@/lib/poster/event';
import {
  parsePuntoTicketCatalog,
  parsePuntoTicketDetail,
  puntoTicketEnrich,
  puntoTicketListingToShow,
  puntoTicketSessionTimes,
  puntoTicketWithSessions,
} from '@/lib/scrapers/puntoticket';
import { isSantiagoRegion } from '@/lib/scrapers/region';
import { ticketeraCategories } from '@/lib/scrapers/ticketeraCategories';
import { ticketmasterEventToShow } from '@/lib/scrapers/ticketmaster';

// A day well before every date used below, so "upcoming" is unambiguous.
const NOW = Date.UTC(2026, 6, 1);

describe('isSantiagoRegion', () => {
  it('keeps venues in the Metropolitan Region however they are written', () => {
    expect(isSantiagoRegion('Movistar Arena - Santiago Centro')).toBe(true);
    expect(isSantiagoRegion('Teatro Ejemplo - Ñuñoa')).toBe(true);
    expect(isSantiagoRegion('Estadio Municipal de San Bernardo')).toBe(true);
    expect(isSantiagoRegion('Sala Ejemplo', 'Providencia', 'Santiago')).toBe(true);
    expect(isSantiagoRegion('Sala Ejemplo', 'La Florida', 'Region Metropolitana')).toBe(true);
  });

  it('drops the rest of the country', () => {
    expect(isSantiagoRegion('Havana Club - Concepción')).toBe(false);
    expect(isSantiagoRegion('Dreams - Temuco', 'Temuco', 'Región de la Araucanía')).toBe(false);
    expect(isSantiagoRegion('Teatro Municipal de Viña del Mar')).toBe(false);
    // "San Pedro" and "El Monte" are deliberately left out of the comuna list.
    expect(isSantiagoRegion('Festival en San Pedro de Atacama')).toBe(false);
  });

  it('is false when the source said nothing about where the event is', () => {
    expect(isSantiagoRegion(null, undefined, '')).toBe(false);
  });
});

describe('santiagoTime on the nights the clocks change', () => {
  it('keeps midnight on its own day when the hour goes back', () => {
    const midnight = santiagoTime(2027, 3, 4);
    expect(santiagoParts(midnight)).toEqual({ year: 2027, month: 3, day: 4, hour: 0, minute: 0 });
    expect(withSantiagoTime(midnight, 20, 0)).toEqual(new Date('2027-04-05T00:00:00Z'));
  });

  it('opens the day at its first instant when midnight is skipped', () => {
    const start = santiagoTime(2026, 8, 6);
    expect(start).toEqual(new Date('2026-09-06T04:00:00Z'));
    expect(santiagoParts(start).day).toBe(6);
    expect(isSantiagoMidnight(start)).toBe(true);
  });
});

describe('parseSpanishDateRange', () => {
  it('reads a single dated line', () => {
    const { startsAt, endsAt } = parseSpanishDateRange('16 de agosto 2026', { now: NOW });
    // No hour printed, so none is given: Santiago midnight is "not stated".
    expect(startsAt).toEqual(santiagoTime(2026, 7, 16));
    expect(isSantiagoMidnight(startsAt!)).toBe(true);
    expect(endsAt).toBeNull();
  });

  it('puts the day at the hour the source did print', () => {
    const { startsAt, endsAt } = parseSpanishDateRange('16 y 17 de agosto 2026', {
      hour: 20,
      minute: 30,
      now: NOW,
    });
    expect(startsAt).toEqual(santiagoTime(2026, 7, 16, 20, 30));
    expect(endsAt).toEqual(santiagoTime(2026, 7, 17, 20, 30));
  });

  it('keeps a day with no hour ahead until that day is over', () => {
    const evening = santiagoTime(2026, 9, 24, 21, 0).getTime();
    const { startsAt } = parseSpanishDateRange('24 y 25 de Octubre de 2026', { now: evening });
    expect(startsAt).toEqual(santiagoTime(2026, 9, 24));
  });

  it('reads a run as its first and last day', () => {
    const { startsAt, endsAt } = parseSpanishDateRange('19 de agosto 2026 - 28 de octubre 2026', {
      now: NOW,
    });
    expect(startsAt).toEqual(santiagoTime(2026, 7, 19));
    // Open to the end of its last day, not shut at the start of it.
    expect(endsAt).toEqual(santiagoTime(2026, 9, 28, 23, 59));
  });

  it('reads a list of days that share one month name', () => {
    const { startsAt, endsAt } = parseSpanishDateRange('21, 22 y 23 de Septiembre 2026', {
      now: NOW,
    });
    expect(startsAt).toEqual(santiagoTime(2026, 8, 21));
    expect(endsAt).toEqual(santiagoTime(2026, 8, 23, 23, 59));
  });

  it('opens on the next day still ahead, not on one already played', () => {
    const now = santiagoTime(2026, 9, 25, 12, 0).getTime();
    const { startsAt } = parseSpanishDateRange('24 y 25 de Octubre de 2026', { now });
    expect(startsAt).toEqual(santiagoTime(2026, 9, 25));
  });

  it('reads a month-only line as covering those months whole', () => {
    const { startsAt, endsAt } = parseSpanishDateRange('Agosto a Octubre 2026', { now: NOW });
    expect(startsAt).toEqual(santiagoTime(2026, 7, 1));
    expect(endsAt).toEqual(santiagoTime(2026, 10, 1));
  });

  it('returns nothing for a line that is not a date at all', () => {
    expect(parseSpanishDateRange('Anticipa tus planes', { now: NOW })).toEqual({
      startsAt: null,
      endsAt: null,
    });
  });
});

describe('ticketeraCategories', () => {
  it('maps ticketera genre labels onto the controlled vocabulary', () => {
    expect(ticketeraCategories('Reggaetón', 'Artista X')).toEqual(['concierto']);
    expect(ticketeraCategories('Post-Hardcore', 'Banda Y')).toEqual(['concierto']);
    expect(ticketeraCategories('Fútbol', 'Club A vs Club B')).toEqual(['deportes']);
    expect(ticketeraCategories('Artes y Teatro', 'Obra Z')).toEqual(['obra-de-teatro']);
    expect(ticketeraCategories('Fiesta Electrónica', 'Noche')).toEqual(['fiesta-y-vida-nocturna']);
    expect(ticketeraCategories('Fonda', 'Dieciocho')).toEqual(['gastronomia']);
  });

  it('falls back to the shared taxonomy when the genre says nothing', () => {
    expect(ticketeraCategories('Nacional', 'Exposición de fotografía')).toEqual(['exposicion']);
    expect(ticketeraCategories(null, 'Algo sin nombre reconocible')).toEqual(['otros']);
  });
});

const CATALOG_HTML = `
<div class="listado--eventos">
  <article id="event_0" class="col-4">
    <a href="/evento/ejemplo-2026" data-ga-tracking="event, Listado, Click, EventoID:ABC123-ClienteID:0">
      <img src="https://cdn.example.test/ejemplo.jpg" class="img--evento"/>
      <div class="evento--box">
        <p class="descripcion"><strong>Sala Ejemplo - Providencia</strong> / Reggaet&#243;n</p>
        <h3 title="Artista Ejemplo">Artista Ejemplo</h3>
        <p class="fecha">16 de agosto 2026</p>
      </div>
    </a>
  </article>
  <article id="event_1" class="col-4">
    <a href="https://www.puntoticket.com/evento/otra-ciudad" data-ga-tracking="EventoID:XYZ999-ClienteID:0">
      <img src="https://cdn.example.test/otra.jpg" class="img--evento"/>
      <div class="evento--box">
        <p class="descripcion"><strong>Sala Regional - Concepci&#243;n</strong> / Rock</p>
        <h3 title="Banda Regional">Banda Regional</h3>
        <p class="fecha">20 de agosto 2026</p>
      </div>
    </a>
  </article>
</div>`;

describe('parsePuntoTicketCatalog', () => {
  it('reads every field the index card carries', () => {
    const cards = parsePuntoTicketCatalog(CATALOG_HTML);
    expect(cards).toHaveLength(2);
    expect(cards[0]).toEqual({
      url: 'https://www.puntoticket.com/evento/ejemplo-2026',
      eventId: 'ABC123',
      title: 'Artista Ejemplo',
      venue: 'Sala Ejemplo - Providencia',
      genre: 'Reggaetón',
      dateText: '16 de agosto 2026',
      imageUrl: 'https://cdn.example.test/ejemplo.jpg',
    });
  });

  it('turns a card into a show with its Santiago date and genre', () => {
    const [card] = parsePuntoTicketCatalog(CATALOG_HTML);
    const show = puntoTicketListingToShow(card, NOW);
    expect(show.externalId).toBe('https://www.puntoticket.com/evento/ejemplo-2026');
    expect(show.sourceUrl).toBe(show.externalId);
    expect(show.startsAt).toEqual(santiagoTime(2026, 7, 16));
    expect(show.venue).toBe('Sala Ejemplo - Providencia');
    expect(show.categories).toEqual(['concierto']);
    // Nothing is invented before the event's own page has been read.
    expect(show.priceCents).toBeNull();
  });
});

const DETAIL_HTML = `
<meta name="description" content="Compra tu entrada para Artista Ejemplo, mi&#233;rcoles 19 de agosto 2026 19:30 hrs. en Sala Ejemplo."/>
<address>
  Sala Ejemplo - Providencia<br>
  <time datetime="19-08-2026 al 28-10-2026">19-08-2026 al 28-10-2026</time><br>
  <time datetime="19:30"> 19:30 Hrs. </time>
</address>
<table>
  <tr><th class="precio-total">Precio desde</th></tr>
  <tr><td class="precio-total">$ 28.750</td></tr>
  <tr><td class="precio-total">$ 14.375</td></tr>
</table>`;

describe('parsePuntoTicketDetail', () => {
  it('reads the run, the curtain time and the cheapest ticket', () => {
    const detail = parsePuntoTicketDetail(DETAIL_HTML);
    expect(detail.hour).toEqual({ hour: 19, minute: 30 });
    expect(detail.dates.startsAt).toEqual(santiagoTime(2026, 7, 19, 19, 30));
    expect(detail.dates.endsAt).toEqual(santiagoTime(2026, 9, 28, 19, 30));
    expect(detail.priceCents).toBe(14375);
    expect(detail.priceText).toBe('14.375 CLP');
    // The generated "Compra tu entrada…" line is a date, not a description.
    expect(detail.description).toBeNull();
  });

  it('takes no date from a marketing landing, which has no <address>', () => {
    const landing = `
      <meta name="description" content="Artista llega a Santiago este 20 de agosto a las 21:00 hrs."/>
      <time datetime="2026-01-16">contador</time>`;
    const detail = parsePuntoTicketDetail(landing);
    expect(detail.dates).toEqual({ startsAt: null, endsAt: null });
    expect(detail.hour).toEqual({ hour: 21, minute: 0 });
    expect(detail.priceCents).toBeNull();
  });

  it('moves a landing show to the hour the landing announced', () => {
    const [card] = parsePuntoTicketCatalog(CATALOG_HTML);
    const show = puntoTicketListingToShow(card, NOW);
    const enriched = puntoTicketEnrich(
      show,
      parsePuntoTicketDetail(
        '<meta name="description" content="… este 16 de agosto a las 21:00 hrs."/>'
      )
    );
    expect(enriched.startsAt).toEqual(santiagoTime(2026, 7, 16, 21, 0));
    expect(enriched.priceCents).toBeNull();
  });

  it('lets the event page override the index card', () => {
    const [card] = parsePuntoTicketCatalog(CATALOG_HTML);
    const enriched = puntoTicketEnrich(
      puntoTicketListingToShow(card, NOW),
      parsePuntoTicketDetail(DETAIL_HTML)
    );
    expect(enriched.startsAt).toEqual(santiagoTime(2026, 7, 19, 19, 30));
    expect(enriched.endsAt).toEqual(santiagoTime(2026, 9, 28, 19, 30));
    expect(enriched.priceCents).toBe(14375);
  });
});

// What /CalendarioEvento/GetEventoCalendarios answers for a stadium tour sold in
// hourly slots over two days. Its landing prints the days and no hour, and used
// to be published as "sábado, 26 de diciembre · 19:00".
const session = (fecha: string) => ({ fecha, id: 1, disponibilidad: 0 });
const TOUR_SESSIONS = ['26', '27'].flatMap((day) =>
  ['10', '11', '14', '15', '16'].map((hour) => session(`2026-12-${day}T${hour}:00:00-03:00`))
);

describe('PuntoTicket sessions', () => {
  const NIGHT_BEFORE = santiagoTime(2026, 11, 25, 22, 0).getTime();
  const tour = puntoTicketListingToShow(
    {
      url: 'https://www.puntoticket.com/tour-ejemplo-2026',
      eventId: 'ABC123',
      title: 'Tour Ejemplo',
      venue: 'Estadio Ejemplo - Macul',
      genre: 'Fútbol',
      dateText: '26 de diciembre 2026 - 27 de diciembre 2026',
      imageUrl: null,
    },
    NIGHT_BEFORE
  );

  it('opens the show on its first session and closes it on its last', () => {
    const show = puntoTicketWithSessions(tour, puntoTicketSessionTimes(TOUR_SESSIONS), NIGHT_BEFORE);
    expect(show.startsAt).toEqual(santiagoTime(2026, 11, 26, 10, 0));
    expect(show.endsAt).toEqual(santiagoTime(2026, 11, 27, 16, 0));
    expect(formatWhen(show.startsAt!, 'show')).toBe('sábado, 26 de diciembre · 10:00');
  });

  it('moves on to the next session once the earlier ones have started', () => {
    const now = santiagoTime(2026, 11, 26, 12, 0).getTime();
    const show = puntoTicketWithSessions(tour, puntoTicketSessionTimes(TOUR_SESSIONS), now);
    expect(show.startsAt).toEqual(santiagoTime(2026, 11, 26, 14, 0));
  });

  it('announces the day alone when the calendar has no sessions', () => {
    const show = puntoTicketWithSessions(tour, [], NIGHT_BEFORE);
    expect(show).toEqual(tour);
    expect(formatWhen(show.startsAt!, 'show')).toBe('sábado, 26 de diciembre');
  });

  it('gives a single session no end', () => {
    const times = puntoTicketSessionTimes([session('2027-01-22T20:00:00-03:00')]);
    const show = puntoTicketWithSessions({ ...tour, endsAt: null }, times, NIGHT_BEFORE);
    expect(show.startsAt).toEqual(santiagoTime(2027, 0, 22, 20, 0));
    expect(show.endsAt).toBeNull();
  });

  it('keeps the end of a run longer than the sessions that were read', () => {
    const end = santiagoTime(2027, 2, 31, 23, 59);
    const show = puntoTicketWithSessions(
      { ...tour, endsAt: end },
      puntoTicketSessionTimes(TOUR_SESSIONS),
      NIGHT_BEFORE
    );
    expect(show.endsAt).toEqual(end);
  });

  it('drops repeats, unreadable entries and the 23:59 a season pass carries', () => {
    expect(
      puntoTicketSessionTimes([
        session('2027-03-24T12:00:00-03:00'),
        session('2027-03-23T12:00:00-03:00'),
        session('2027-03-24T12:00:00-03:00'),
        session('2027-12-31T23:59:00-03:00'),
        { fecha: null },
        {},
      ])
    ).toEqual([santiagoTime(2027, 2, 23, 12, 0), santiagoTime(2027, 2, 24, 12, 0)]);
  });
});

describe('ticketmasterEventToShow', () => {
  const santiagoEvent = {
    id: 17774,
    link: 'ejemplo-2026',
    name: 'Ejemplo en Vivo',
    description: '12 de Diciembre 2026',
    category: 'Música',
    thumbImage: 'https://cdn.example.test/640.png',
    homepageImage: 'https://cdn.example.test/1920.png',
    venue: {
      name: 'Sala Ejemplo',
      address: { city: 'Providencia', province: 'Región Metropolitana', street: 'Calle 123' },
    },
  };

  it('maps a Santiago event onto a linkable show', () => {
    const show = ticketmasterEventToShow(santiagoEvent, NOW);
    expect(show).not.toBeNull();
    expect(show!.externalId).toBe('https://www.ticketmaster.cl/event/ejemplo-2026');
    // The API states no hour, and none is invented.
    expect(show!.startsAt).toEqual(santiagoTime(2026, 11, 12));
    expect(show!.venue).toBe('Sala Ejemplo');
    expect(show!.categories).toEqual(['concierto']);
    expect(show!.imageUrl).toBe('https://cdn.example.test/1920.png');
    // The API exposes no price, and none is invented.
    expect(show!.priceCents).toBeNull();
    expect(show!.priceText).toBeNull();
  });

  it('drops events outside the Metropolitan Region', () => {
    expect(
      ticketmasterEventToShow(
        {
          ...santiagoEvent,
          venue: {
            name: 'Dreams - Temuco',
            address: { city: 'Temuco', province: 'Región de la Araucanía', street: null },
          },
        },
        NOW
      )
    ).toBeNull();
  });

  it('drops standing promotions that carry no date', () => {
    expect(
      ticketmasterEventToShow({ ...santiagoEvent, description: 'Anticipa tus planes' }, NOW)
    ).toBeNull();
  });

  it('drops entries with no link to the event page', () => {
    expect(ticketmasterEventToShow({ ...santiagoEvent, link: null }, NOW)).toBeNull();
  });
});
