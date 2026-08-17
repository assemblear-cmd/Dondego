import {
  extractJsonLdEventsFromHtml,
  isInSantiago,
  ticketplusEventUrlsFromSitemap,
  ticketplusPlace,
  ticketplusTitle,
} from '@/lib/scrapers';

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
// platform publishes a bare `Event` (no MusicEvent/TheaterEvent refinement),
// which is why the adapter leaves categorisation to runScrape instead of
// trusting the schema type.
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
