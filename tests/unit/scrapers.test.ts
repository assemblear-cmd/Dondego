import {
  extractJsonLdEventsFromHtml,
  isInSantiago,
  ticketplusDescription,
  ticketplusEventUrlsFromSitemap,
  ticketplusPlace,
  ticketplusStartTime,
  ticketplusTitle,
} from '@/lib/scrapers';
import { isSantiagoMidnight, santiagoTime, withSantiagoTime } from '@/lib/scrapers/dates';

// Ticketplus discovery: the sitemap is the only thing that enumerates the
// catalogue, so what this filter keeps decides what the site can ever show.

const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.cl/</loc><lastmod>2026-01-15</lastmod></url>
  <url><loc>https://example.cl/events/demo-show</loc><lastmod>2026-01-15</lastmod></url>
  <url><loc>https://example.cl/events/otra-obra-2026-03-01-20-00-00-0300</loc></url>
  <url><loc>https://example.cl/companies/una-sala</loc></url>
  <url><loc>https://example.cl/taxons/musica</loc></url>
  <url><loc>https://example.cl/states/region</loc></url>
</urlset>`;

describe('ticketplusEventUrlsFromSitemap', () => {
  it('keeps every event page and nothing else', () => {
    expect(ticketplusEventUrlsFromSitemap(SITEMAP)).toEqual([
      'https://example.cl/events/demo-show',
      'https://example.cl/events/otra-obra-2026-03-01-20-00-00-0300',
    ]);
  });

  it('drops company, taxon and state pages, which carry no Event markup', () => {
    const urls = ticketplusEventUrlsFromSitemap(SITEMAP);
    expect(urls.some((u) => u.includes('/companies/'))).toBe(false);
    expect(urls.some((u) => u.includes('/taxons/'))).toBe(false);
    expect(urls.some((u) => u.includes('/states/'))).toBe(false);
  });

  it('de-duplicates a slug listed more than once', () => {
    const xml = `<urlset>
      <url><loc>https://example.cl/events/demo-show</loc></url>
      <url><loc>https://example.cl/events/demo-show</loc></url>
    </urlset>`;
    expect(ticketplusEventUrlsFromSitemap(xml)).toEqual(['https://example.cl/events/demo-show']);
  });

  it('tolerates whitespace around the URL and an empty sitemap', () => {
    expect(
      ticketplusEventUrlsFromSitemap('<urlset><url><loc>\n  https://example.cl/events/x\n</loc></url></urlset>')
    ).toEqual(['https://example.cl/events/x']);
    expect(ticketplusEventUrlsFromSitemap('<urlset></urlset>')).toEqual([]);
  });
});

// A Ticketplus event page, reduced to the markup the adapter relies on. The
// platform's schema type is a bare `Event` or the shelf the event is on, not
// what the event is; see ticketplus-categories.test.ts for what is read instead.
describe('extractJsonLdEventsFromHtml on a Ticketplus event page', () => {
  const html = `<html><head>
    <script type="application/ld+json">{
      "@context": "https://schema.org",
      "@type": "Event",
      "name": "Concierto de ejemplo",
      "startDate": "2099-08-21",
      "endDate": "2099-08-22",
      "url": "https://example.cl/events/demo-show",
      "location": {"@type": "Place", "name": "Sala de Ejemplo"},
      "offers": {"@type": "AggregateOffer", "price": "5500", "priceCurrency": "CLP"}
    }</script>
  </head><body></body></html>`;

  it('reads the name, venue, instant and cheapest offer', () => {
    const [show] = extractJsonLdEventsFromHtml(html, 'https://example.cl/events/demo-show');
    expect(show.title).toBe('Concierto de ejemplo');
    expect(show.venue).toBe('Sala de Ejemplo');
    // CLP minor units are whole pesos.
    expect(show.priceCents).toBe(5500);
    expect(show.currency).toBe('CLP');
    expect(show.startsAt?.toISOString().slice(0, 10)).toBe('2099-08-21');
  });

  it('carries the source link every listing query requires', () => {
    const [show] = extractJsonLdEventsFromHtml(html, 'https://example.cl/events/demo-show');
    expect(show.sourceUrl).toBe('https://example.cl/events/demo-show');
  });

  it('reports the schema type as a bare event, so runScrape derives the category', () => {
    const [show] = extractJsonLdEventsFromHtml(html, 'https://example.cl/events/demo-show');
    expect(show.schemaTypes).toEqual(['event']);
  });
});

// Roughly one Ticketplus event in six has its JSON-LD title mangled down to
// ASCII while the page's own og:title stays intact.
describe('ticketplusTitle', () => {
  const page = (ogTitle: string) =>
    `<html><head><meta property="og:title" content="${ogTitle}"></head></html>`;

  it('leaves an undamaged title untouched', () => {
    const html = page('Entradas para Otra cosa - Ticketplus');
    expect(ticketplusTitle('Concierto de ejemplo', html)).toBe('Concierto de ejemplo');
  });

  it('recovers degree signs, bullets and accents from og:title', () => {
    const html = page('Entradas para Concierto N°15 • Appassionato - Ticketplus');
    expect(ticketplusTitle('Concierto N?15 ? Appassionato', html)).toBe('Concierto N°15 • Appassionato');
  });

  it('recovers accents that were dropped without leaving a question mark', () => {
    const html = page('Entradas para Fiesta de Año Nuevo - Ticketplus');
    expect(ticketplusTitle('Fiesta de Ano Nuevo', html)).toBe('Fiesta de Año Nuevo');
  });

  it('strips the Entradas para prefix and the Ticketplus suffix', () => {
    const html = page('Entradas para ¡Únete a la Famiglia! – Campaña de Abonados - Ticketplus');
    expect(ticketplusTitle('?Unete a la Famiglia! ? Campana de Abonados', html)).toBe(
      '¡Únete a la Famiglia! – Campaña de Abonados'
    );
  });

  it('keeps the original when the question mark is really part of the title', () => {
    const html = page('Entradas para ¿Quién es? - Ticketplus');
    expect(ticketplusTitle('¿Quién es?', html)).toBe('¿Quién es?');
  });

  it('falls back to the JSON-LD title when the page carries no og:title', () => {
    expect(ticketplusTitle('Concierto N?15', '<html><head></head></html>')).toBe('Concierto N?15');
  });
});

// Most Ticketplus listings publish a bare date, which would otherwise put a
// quarter of the catalogue on at midnight. The hour the buyer is shown lives in
// the page's meta description and again in the description block.
describe('ticketplusStartTime', () => {
  it('reads the hour off the meta description', () => {
    const html =
      '<html><head><meta name="description" content="Ven y disfruta de Concierto N°15. ' +
      'Viernes 21 AGO - 19:30 hrs  Gran Sala Sinfónica Nacional"></head></html>';
    expect(ticketplusStartTime(html)).toEqual({ hour: 19, minute: 30 });
  });

  it('falls back to the description block when no meta names a time', () => {
    const html =
      '<html><body><div class="col-md-12 description-content">' +
      '<p>Viernes 21 y sábado 22 de agosto de 2026 / 21:00 horas.</p>' +
      '</div></body></html>';
    expect(ticketplusStartTime(html)).toEqual({ hour: 21, minute: 0 });
  });

  it('requires the unit, so a price is never read as a showtime', () => {
    const html =
      '<html><head><meta property="og:description" content="Entradas desde $5.500. Sábado 22 AGO">' +
      '</head></html>';
    expect(ticketplusStartTime(html)).toBeNull();
  });

  it('is null on a page that names no time at all', () => {
    expect(ticketplusStartTime('<html><head></head><body></body></html>')).toBeNull();
  });
});

// Ticketplus's own JSON-LD `description` has every tag dropped and nothing put
// back, so its paragraphs arrive glued into one unreadable block. The marked-up
// block on the page is read instead.
describe('ticketplusDescription', () => {
  const html =
    '<html><body><div class="col-md-12 description-content">' +
    '<p>Gran Sala Sinf&oacute;nica Nacional</p>' +
    '<p>Av. Vicu&ntilde;a Mackenna 20, Providencia</p>' +
    '<p>Orquesta Sinf&oacute;nica<br>Director: <strong>Rodolfo Fischer</strong>: invitado</p>' +
    '</div></body></html>';

  it('keeps the paragraphs the source wrote', () => {
    expect(ticketplusDescription(html)).toBe(
      'Gran Sala Sinfónica Nacional\n\n' +
        'Av. Vicuña Mackenna 20, Providencia\n\n' +
        'Orquesta Sinfónica\nDirector: Rodolfo Fischer: invitado'
    );
  });

  it('is null when the page carries no description block', () => {
    expect(ticketplusDescription('<html><body><p>Otra cosa</p></body></html>')).toBeNull();
  });
});

// What the adapter does with the hour it recovered: move the stored midnight to
// the wall-clock time the venue printed.
describe('Santiago wall-clock helpers', () => {
  it('recognises the midnight a bare date leaves behind', () => {
    expect(isSantiagoMidnight(santiagoTime(2026, 7, 21))).toBe(true);
    expect(isSantiagoMidnight(santiagoTime(2026, 7, 21, 19, 30))).toBe(false);
  });

  it('moves an instant to a time on the same Santiago day', () => {
    expect(withSantiagoTime(santiagoTime(2026, 7, 21), 19, 30)).toEqual(
      santiagoTime(2026, 7, 21, 19, 30)
    );
  });

  it('keeps the day when the device clock is nowhere near Santiago', () => {
    // 23:00 in Santiago is already the next day in UTC; the Santiago day is
    // what the venue means.
    expect(withSantiagoTime(santiagoTime(2026, 7, 21, 23, 0), 19, 30)).toEqual(
      santiagoTime(2026, 7, 21, 19, 30)
    );
  });
});

// The site covers Santiago; Ticketplus sells for the whole country, and writes
// the region as inconsistent free text.
describe('isInSantiago', () => {
  it('accepts the Región Metropolitana however it is spelled', () => {
    expect(isInSantiago({ region: 'Región Metropolitana', lat: null, lon: null })).toBe(true);
    expect(isInSantiago({ region: 'region metropolitana', lat: null, lon: null })).toBe(true);
    expect(isInSantiago({ region: 'Santiago de', lat: null, lon: null })).toBe(true);
  });

  it('rejects other regions, including both spellings of Biobío', () => {
    for (const region of ['Región del Biobío', 'Bío Bío', 'Los Lagos', 'Valparaíso', 'Ñuble']) {
      expect(isInSantiago({ region, lat: null, lon: null })).toBe(false);
    }
  });

  it('falls back to coordinates when the region is blank', () => {
    // Centro Cultural Estación Mapocho — region empty, commune "Santiago".
    expect(isInSantiago({ region: '', lat: -33.4324, lon: -70.6547 })).toBe(true);
    expect(isInSantiago({ region: null, lat: null, lon: null })).toBe(false);
  });

  it('keeps the nearest other metropolitan areas outside the box', () => {
    expect(isInSantiago({ region: '', lat: -33.0472, lon: -71.6127 })).toBe(false); // Valparaíso
    expect(isInSantiago({ region: '', lat: -33.0153, lon: -71.5501 })).toBe(false); // Viña del Mar
    expect(isInSantiago({ region: '', lat: -34.1708, lon: -70.7444 })).toBe(false); // Rancagua
    expect(isInSantiago({ region: '', lat: -36.8201, lon: -73.0444 })).toBe(false); // Concepción
  });

  it('keeps outlying Región Metropolitana communes inside it', () => {
    expect(isInSantiago({ region: '', lat: -33.6875, lon: -71.2153 })).toBe(false); // Melipilla, west of the box
    expect(isInSantiago({ region: '', lat: -33.2019, lon: -70.6753 })).toBe(true); // Colina
    expect(isInSantiago({ region: '', lat: -33.7333, lon: -70.7411 })).toBe(true); // Buin
  });
});

describe('ticketplusPlace', () => {
  const page = (location: string) =>
    `<html><head><script type="application/ld+json">{"@type":"Event","name":"x","location":${location}}</script></head></html>`;

  it('reads the region, commune and coordinates off the Event node', () => {
    const place = ticketplusPlace(
      page(
        '{"@type":"Place","name":"Gran Sala","address":{"addressLocality":"Providencia","addressRegion":"Región Metropolitana"},"geo":{"latitude":"-33.4380658","longitude":"-70.6338087"}}'
      )
    );
    expect(place).toEqual({
      region: 'Región Metropolitana',
      locality: 'Providencia',
      lat: -33.4380658,
      lon: -70.6338087,
    });
  });

  it('returns nulls when the page has no Event or no address', () => {
    expect(ticketplusPlace('<html></html>')).toEqual({
      region: null,
      locality: null,
      lat: null,
      lon: null,
    });
    expect(ticketplusPlace(page('{"@type":"Place","name":"Sala"}'))).toEqual({
      region: null,
      locality: null,
      lat: null,
      lon: null,
    });
  });

  it('ignores a Product node that carries no place', () => {
    const html = `<html><head>
      <script type="application/ld+json">{"@type":"Product","name":"x"}</script>
      <script type="application/ld+json">{"@type":"Event","name":"y","location":{"@type":"Place","address":{"addressRegion":"Región Metropolitana"}}}</script>
    </head></html>`;
    expect(ticketplusPlace(html).region).toBe('Región Metropolitana');
  });
});
