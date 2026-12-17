// The five sources the 2026-08-29 coverage audit found missing. Each is here
// because the generic JSON-LD adapter read zero events off it, so what is
// pinned below is the *one thing* about each source that made it readable —
// change that and the source silently goes back to yielding nothing.

import {
  cclmAgendaDate,
  cclmDetailLinks,
  cclmPriceText,
  cclmShowFromPage,
  cclmTime,
} from '@/lib/scrapers/cclm';
import { clcTime, messageBox } from '@/lib/scrapers/culturalLasCondes';
import { santiagoTime } from '@/lib/scrapers/dates';
import { eventbriteInstant, eventbriteShows, serverData } from '@/lib/scrapers/eventbrite';
import { feverPlanUrls } from '@/lib/scrapers/fever';
import { icsEventsToShows, icsInstant, parseIcs, unfoldIcs } from '@/lib/scrapers/ical';
import { eventPageCover } from '@/lib/scrapers/meetup';

// ---- iCalendar (Municipalidad de Lo Barnechea) ------------------------------

describe('unfoldIcs', () => {
  it('joins a value the feed wrapped onto the next line', () => {
    // RFC 5545 folds at 75 octets with one leading space — which is exactly how
    // the event URLs arrive, so a parser that reads lines naively stores a
    // truncated link and every one of those rows is dropped as unreachable.
    const folded =
      'URL:https://example.cl/eventos/un-evento-con-un-slug-muy-largo\r\n -y-mas-todavia/';
    expect(unfoldIcs(folded)).toEqual([
      'URL:https://example.cl/eventos/un-evento-con-un-slug-muy-largo-y-mas-todavia/',
    ]);
  });

  it('treats a tab continuation the same as a space, and adds no character of its own', () => {
    // The fold point is arbitrary, so exactly one leading whitespace character
    // is removed and the halves are joined as they were written.
    expect(unfoldIcs('SUMMARY:Taller de prima\r\n\tvera')).toEqual(['SUMMARY:Taller de primavera']);
  });
});

describe('icsInstant', () => {
  it('reads a UTC stamp as the instant it states', () => {
    expect(icsInstant('', '20260830T104500Z')?.toISOString()).toBe('2026-08-30T10:45:00.000Z');
  });

  it('reads a floating stamp as Santiago wall-clock, not the host timezone', () => {
    expect(icsInstant('', '20260830T074500')?.getTime()).toBe(
      santiagoTime(2026, 7, 30, 7, 45).getTime()
    );
  });

  it('reads a date-only value as Santiago midnight', () => {
    expect(icsInstant('VALUE=DATE', '20260830')?.getTime()).toBe(santiagoTime(2026, 7, 30).getTime());
  });
});

const ICS = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:465@example.cl
DTSTART:20990830T104500Z
DTEND:20990830T160000Z
URL:https://example.cl/eventos/trekking-de-ejemplo/
SUMMARY:Trekking de ejemplo
DESCRIPTION:Un panorama al aire libre\\, con charla incluida
CATEGORIES:Vecinos
LOCATION:Gimnasio Municipal\\, Cuatro Vientos 13553\\, Santiago\\, Chile
END:VEVENT
BEGIN:VEVENT
UID:3@example.cl
DTSTART:20210907T223000Z
DTEND:20210908T000000Z
URL:https://example.cl/eventos/taller-antiguo/
SUMMARY:Taller de hace años
END:VEVENT
END:VCALENDAR`;

describe('parseIcs / icsEventsToShows', () => {
  it('reads every field the Show row needs off one VEVENT', () => {
    const [first] = parseIcs(ICS);
    expect(first.summary).toBe('Trekking de ejemplo');
    expect(first.url).toBe('https://example.cl/eventos/trekking-de-ejemplo/');
    expect(first.categories).toBe('Vecinos');
    // The escaped comma is text, not a field separator.
    expect(first.description).toBe('Un panorama al aire libre, con charla incluida');
  });

  it('keeps the venue name and drops the address that follows it', () => {
    const [show] = icsEventsToShows(ICS, 'https://example.cl/events.ics');
    expect(show.venue).toBe('Gimnasio Municipal');
  });

  it('leaves the price unstated rather than assuming a municipal event is free', () => {
    const [show] = icsEventsToShows(ICS, 'https://example.cl/events.ics');
    expect(show.priceText).toBeNull();
    expect(show.priceCents).toBeNull();
  });

  it('drops what the calendar has already run — the feed carries the whole archive', () => {
    expect(icsEventsToShows(ICS, 'https://example.cl/events.ics').map((s) => s.title)).toEqual([
      'Trekking de ejemplo',
    ]);
  });

  it('keeps a run that opened in the past but has not closed', () => {
    const open = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:9@example.cl
DTSTART:20260813T120000Z
DTEND:20990912T200000Z
URL:https://example.cl/eventos/exposicion/
SUMMARY:Exposición en curso
END:VEVENT
END:VCALENDAR`;
    expect(icsEventsToShows(open, 'https://example.cl/events.ics')).toHaveLength(1);
  });

  it('takes the cover the feed attaches, folded line and all', () => {
    // lobarnechea.cl attaches every event's featured image, and until this was
    // read its exhibitions stood on the calendar as blank gradient tiles.
    const withCover = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:576@example.cl
DTSTART:20261022T113000Z
DTEND:20990126T200000Z
URL:https://example.cl/eventos/una-mirada-en-colores/
SUMMARY:Una mirada en colores
ATTACH;FMTTYPE=image/jpeg:https://example.cl/wp-content/uploads/2026/1
 0/Jose-Santos-Guerra-2.jpeg
ATTACH;FMTTYPE=image/jpeg:https://example.cl/wp-content/uploads/galeria.jpeg
END:VEVENT
END:VCALENDAR`;
    const [show] = icsEventsToShows(withCover, 'https://example.cl/events.ics');
    expect(show.imageUrl).toBe(
      'https://example.cl/wp-content/uploads/2026/10/Jose-Santos-Guerra-2.jpeg'
    );
  });

  it('does not mistake an attached document for a cover', () => {
    const withPdf = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:577@example.cl
DTSTART:20990126T200000Z
URL:https://example.cl/eventos/bases/
SUMMARY:Concurso
ATTACH;FMTTYPE=application/pdf:https://example.cl/bases.pdf
ATTACH:https://example.cl/programa
ATTACH;ENCODING=BASE64;VALUE=BINARY:iVBORw0KGgo=
END:VEVENT
END:VCALENDAR`;
    const [show] = icsEventsToShows(withPdf, 'https://example.cl/events.ics');
    expect(show.imageUrl).toBeNull();
  });
});

// ---- Eventbrite -------------------------------------------------------------

describe('serverData', () => {
  it('reads the payload past every brace inside its own strings', () => {
    // The real page is ~700 KB of JSON whose descriptions are full of braces; a
    // lazy regex stops at the first `}` in one of them and the source then
    // reads as "shape changed" rather than as a catalogue.
    const html = `<script>window.__SERVER_DATA__ = {"a": "}}} not the end {{{", "b": {"c": 1}};</script>`;
    expect(serverData(html)).toEqual({ a: '}}} not the end {{{', b: { c: 1 } });
  });

  it('answers null when the page carries no payload at all', () => {
    expect(serverData('<html><body>nada</body></html>')).toBeNull();
  });
});

describe('eventbriteInstant', () => {
  it('combines the separate date and time fields as Santiago wall-clock', () => {
    expect(eventbriteInstant('2026-09-08', '17:00')?.getTime()).toBe(
      santiagoTime(2026, 8, 8, 17, 0).getTime()
    );
  });

  it('falls back to midnight when the listing states no time', () => {
    expect(eventbriteInstant('2026-09-08', null)?.getTime()).toBe(santiagoTime(2026, 8, 8).getTime());
  });
});

describe('eventbriteShows', () => {
  const data = {
    search_data: {
      events: {
        results: [
          {
            id: '1993705029412',
            name: 'Feria de ejemplo',
            summary: 'Una feria',
            url: 'https://www.eventbrite.cl/e/feria-de-ejemplo-tickets-1993705029412?aff=ebdssbdestsearch',
            start_date: '2026-09-08',
            start_time: '17:00',
            end_date: '2026-09-08',
            end_time: '20:00',
            is_online_event: false,
            primary_venue: { name: 'Hotel de Ejemplo', address: { city: 'Las Condes' } },
            image: { url: 'https://img.example.cl/1.jpg' },
          },
          {
            id: '2',
            name: 'Webinar de ejemplo',
            url: 'https://www.eventbrite.cl/e/webinar-2',
            start_date: '2026-09-09',
            is_online_event: true,
          },
        ],
      },
    },
  };

  it('keeps the venue, the image and a link stripped of its tracking query', () => {
    const [show] = eventbriteShows(data);
    expect(show.title).toBe('Feria de ejemplo');
    expect(show.venue).toBe('Hotel de Ejemplo');
    expect(show.imageUrl).toBe('https://img.example.cl/1.jpg');
    expect(show.sourceUrl).toBe(
      'https://www.eventbrite.cl/e/feria-de-ejemplo-tickets-1993705029412'
    );
  });

  it('drops online-only events — a webinar is not a panorama in Santiago', () => {
    expect(eventbriteShows(data).map((s) => s.title)).toEqual(['Feria de ejemplo']);
  });

  it('states no price, because the search payload carries none', () => {
    expect(eventbriteShows(data)[0].priceText).toBeNull();
  });
});

// ---- Fever ------------------------------------------------------------------

describe('feverPlanUrls', () => {
  it('takes the plan URLs out of the listing ItemList', () => {
    const html = `<script type="application/ld+json">{
      "@context": "http://www.schema.org", "@type": "ItemList",
      "itemListElement": [
        {"position": 1, "type": "ListItem", "url": "https://feverup.com/m/658965"},
        {"position": 2, "type": "ListItem", "url": "https://feverup.com/m/673045?utm_source=x"},
        {"position": 3, "type": "ListItem", "url": "https://feverup.com/es/santiago/top-10"}
      ]}</script>`;
    // The same ItemList also lists section pages; only the /m/<id> plans carry
    // Event markup, and the tracking query is not part of a plan's identity.
    expect(feverPlanUrls(html)).toEqual([
      'https://feverup.com/m/658965',
      'https://feverup.com/m/673045',
    ]);
  });

  it('yields nothing on a page with no ItemList', () => {
    expect(feverPlanUrls('<html></html>')).toEqual([]);
  });
});

// ---- Centro Cultural La Moneda ----------------------------------------------

describe('cclmDetailLinks', () => {
  it('keeps activity and exhibition pages and drops the section indexes', () => {
    const html = `
      <a href="https://www.cclm.cl/actividades/chilenidad/">Chilenidad</a>
      <a href="https://www.cclm.cl/actividades/chilenidad/">Chilenidad again</a>
      <a href="https://www.cclm.cl/exposiciones/una-muestra/">Muestra</a>
      <a href="https://www.cclm.cl/exposiciones/futuras-exposiciones/">Futuras</a>
      <a href="https://www.cclm.cl/exposiciones/exposiciones-anteriores/">Anteriores</a>`;
    expect(cclmDetailLinks(html)).toEqual([
      'https://www.cclm.cl/actividades/chilenidad/',
      'https://www.cclm.cl/exposiciones/una-muestra/',
    ]);
  });
});

describe('cclmAgendaDate and cclmTime', () => {
  it('prefers the day the booking link states as data', () => {
    const html =
      '<a href="https://www.cclm.cl/ticketera/?pid=570432&agenda=05-09-2026">Inscripciones</a>';
    expect(cclmAgendaDate(html)?.getTime()).toBe(santiagoTime(2026, 8, 5).getTime());
  });

  it('reads the first function off a time line naming several', () => {
    expect(cclmTime('19:00 y 21:30 horas')).toEqual({ hour: 19, minute: 0 });
    expect(cclmTime(null)).toBeNull();
  });
});

describe('cclmShowFromPage', () => {
  const page = `<html><head>
    <meta property="og:title" content="Ecos a la distancia - Centro Cultural La Moneda" />
    <meta property="og:image" content="https://cdn.example.cl/ecos.jpg" />
    <meta property="og:description" content="Un conversatorio" />
    </head><body>
    <div class="coordinates__date">Sábado 05 de septiembre, 2026</div>
    <div class="coordinates__time">15:00 horas</div>
    <div class="singles--coordinates"><span class="w-light">Sala de cine | Nivel -2</span></div>
    <div class="singles--coordinates"><span class="w-light">Entrada liberada</span></div>
    <a href="https://www.cclm.cl/ticketera/?pid=570432&agenda=05-09-2026">Inscripciones</a>
    </body></html>`;
  const url = 'https://www.cclm.cl/actividades/ecos-a-la-distancia/';
  // A day inside the run, so the "already finished" guard cannot decide the case.
  const now = santiagoTime(2026, 8, 1).getTime();

  it('puts the booking link’s day together with the printed time', () => {
    expect(cclmShowFromPage(page, url, now)!.startsAt?.getTime()).toBe(
      santiagoTime(2026, 8, 5, 15, 0).getTime()
    );
  });

  it('strips the site name from the title and keeps the hall, not the level', () => {
    const show = cclmShowFromPage(page, url, now)!;
    expect(show.title).toBe('Ecos a la distancia');
    expect(show.venue).toBe('Sala de cine');
  });

  it('stores "Entrada liberada" as what the page says about admission', () => {
    expect(cclmPriceText(page)).toBe('Entrada liberada');
  });

  it('falls back to the printed Spanish date when there is no booking link', () => {
    const withoutLink = page.replace(/<a href="[^"]*ticketera[^"]*">[^<]*<\/a>/, '');
    expect(cclmShowFromPage(withoutLink, url, now)!.startsAt?.getTime()).toBe(
      santiagoTime(2026, 8, 5, 15, 0).getTime()
    );
  });
});

// ---- Corporación Cultural Las Condes ----------------------------------------

describe('messageBox', () => {
  const page = `
    <div class="vc_message_box"><div class="vc_message_box-icon"><i class="far fa-clock"></i></div><p>5 de septiembre al 4 de octubre de 2026<br />
Sábado, 20:00 horas y domingo, 19:00 horas</p>
</div>
    <div class="vc_message_box"><div class="vc_message_box-icon"><i class="fas fa-tag"></i></div><p>$ 15.000 general<br />$ 13.000 Tarjeta Vecino</p>
</div>`;

  it('picks the box by its icon, since nothing else distinguishes them', () => {
    expect(messageBox(page, 'fa-clock')).toContain('5 de septiembre al 4 de octubre de 2026');
    expect(messageBox(page, 'fa-tag')?.split('\n')[0]).toBe('$ 15.000 general');
  });

  it('answers null for a box the post does not have', () => {
    expect(messageBox(page, 'fa-map')).toBeNull();
  });

  it('reads the first function’s time out of a two-function line', () => {
    expect(clcTime('Sábado, 20:00 horas y domingo, 19:00 horas')).toEqual({ hour: 20, minute: 0 });
  });
});

// ---- Meetup Santiago --------------------------------------------------------
//
// Meetup is the one source here whose markup was never the problem: the search
// page's JSON-LD reads fine, but its `image` is the group's stock cover for
// every event alike. The event page's og:image is the only place the photo an
// organiser uploaded appears, so this is what stands between a listing and a
// blank tile.

describe('eventPageCover', () => {
  const EVENT_URL = 'https://www.meetup.com/fitfam-santiago/events/316077449/';

  it('takes the photo the event page names for itself', () => {
    const page =
      '<meta property="og:image" content="https://secure.meetupstatic.com/photos/event/5/c/1/f/600_523463583.jpeg" data-next-head=""/>';
    expect(eventPageCover(page, EVENT_URL)).toBe(
      'https://secure.meetupstatic.com/photos/event/5/c/1/f/600_523463583.jpeg'
    );
  });

  it('answers null when the page repeats the group’s stock cover', () => {
    // A group with no photo prints the same fallback on the event page, and an
    // absolute copy of it is no more of a poster than the relative one was.
    const page =
      '<meta property="og:image" content="/images/fallbacks/redesign/group-cover-5-square.webp"/>';
    expect(eventPageCover(page, EVENT_URL)).toBeNull();
  });

  it('answers null for a page with no og:image at all', () => {
    expect(eventPageCover('<html><head><title>Meetup</title></head></html>', EVENT_URL)).toBeNull();
  });
});
