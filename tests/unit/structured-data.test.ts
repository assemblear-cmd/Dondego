import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STATIC_ROUTES } from '@/lib/seo';
import {
  nativeEventJsonLd,
  serializeJsonLd,
  showJsonLd,
  type NativeEventJsonLdInput,
  type ShowJsonLdInput,
} from '@/lib/structured-data';

const show: ShowJsonLdInput = {
  id: 'show1',
  title: 'Fuente Carrasco',
  description: '  Una obra\n\nen dos actos. ',
  startsAt: new Date('2026-12-20T23:00:00.000Z'),
  endsAt: null,
  venue: 'Sala Principal',
  city: 'Santiago',
  priceText: null,
  priceCents: 15000,
  currency: 'clp',
  sourceUrl: 'https://tickets.example/evento/fuente-carrasco',
  imageUrl: 'https://cdn.example/poster.jpg',
  organizer: { name: 'Teatro Ejemplo' },
  theater: { name: 'Teatro Ejemplo' },
};

describe('showJsonLd', () => {
  it('describes a listing as an Event at its own address', () => {
    const data = showJsonLd(show)!;
    expect(data['@type']).toBe('Event');
    expect(data.url).toMatch(/\/shows\/fuente-carrasco-show1$/);
    expect(data.startDate).toBe('2026-12-20T23:00:00.000Z');
    expect(data.description).toBe('Una obra en dos actos.');
    expect(data.location).toMatchObject({
      name: 'Sala Principal',
      address: { addressLocality: 'Santiago', addressCountry: 'CL' },
    });
  });

  it('states the price in whole pesos with the currency Google requires', () => {
    expect(showJsonLd(show)!.offers).toEqual({
      '@type': 'Offer',
      price: 15000,
      priceCurrency: 'CLP',
      url: 'https://tickets.example/evento/fuente-carrasco',
    });
  });

  it('says nothing at all about a listing with no start time', () => {
    expect(showJsonLd({ ...show, startsAt: null })).toBeNull();
  });

  it('leaves the offer out when the price is unknown', () => {
    const data = showJsonLd({ ...show, priceCents: null, priceText: 'Por confirmar' })!;
    expect(data).not.toHaveProperty('offers');
  });

  it('offers a free listing at zero', () => {
    const data = showJsonLd({ ...show, priceCents: null, priceText: 'Entrada liberada' })!;
    expect(data.offers).toMatchObject({ price: 0, priceCurrency: 'CLP' });
  });

  it('prints an end date only for a run that outlasts its start', () => {
    expect(showJsonLd(show)).not.toHaveProperty('endDate');
    const run = showJsonLd({ ...show, endsAt: new Date('2027-01-10T23:00:00.000Z') })!;
    // The run's last day is known; the hour stored with it is when that day's
    // function starts, not when anything ends, so it is not published.
    expect(run.endDate).toBe('2027-01-10');
  });

  it('keeps the closing time when the event ends the day it starts', () => {
    const evening = showJsonLd({ ...show, endsAt: new Date('2026-12-21T01:30:00.000Z') })!;
    expect(evening.endDate).toBe('2026-12-21T01:30:00.000Z');
  });
});

const event: NativeEventJsonLdInput = {
  id: 'ev1',
  title: 'Cata de vinos',
  description: 'Descripción larga.',
  shortDescription: 'Seis copas, un sommelier.',
  startsAt: new Date('2026-12-22T23:00:00.000Z'),
  endsAt: new Date('2026-12-23T01:00:00.000Z'),
  venue: 'Bodega Ejemplo',
  city: 'Santiago',
  address: 'Av. Ejemplo 123',
  coverImage: 'https://cdn.example/cata.jpg',
  isFree: false,
  organizer: { name: 'Persona' },
  organization: { name: 'Bodega Ejemplo' },
  ticketTypes: [
    { name: 'General', priceCents: 25000, currency: 'CLP', quantity: 40, sold: 40, status: 'ACTIVE' },
    { name: 'VIP', priceCents: 45000, currency: 'CLP', quantity: 10, sold: 2, status: 'ACTIVE' },
    { name: 'Retirada', priceCents: 1000, currency: 'CLP', quantity: 10, sold: 0, status: 'PAUSED' },
  ],
};

describe('nativeEventJsonLd', () => {
  it('lists one offer per ticket type on sale, with its availability', () => {
    const data = nativeEventJsonLd(event);
    expect(data.url).toMatch(/\/events\/ev1$/);
    expect(data.offers).toEqual([
      expect.objectContaining({ name: 'General', price: 25000, availability: 'https://schema.org/SoldOut' }),
      expect.objectContaining({ name: 'VIP', price: 45000, availability: 'https://schema.org/InStock' }),
    ]);
  });

  it('credits the organization page over the personal account', () => {
    expect(nativeEventJsonLd(event).organizer).toEqual({
      '@type': 'Organization',
      name: 'Bodega Ejemplo',
    });
  });

  it('prices every ticket of a free event at zero', () => {
    const data = nativeEventJsonLd({ ...event, isFree: true });
    expect((data.offers as { price: number }[]).every((offer) => offer.price === 0)).toBe(true);
  });
});

describe('serializeJsonLd', () => {
  it('cannot be closed from inside a scraped title', () => {
    const html = serializeJsonLd({ name: '</script><script>alert(1)</script>' });
    expect(html).not.toContain('<');
    expect(JSON.parse(html).name).toBe('</script><script>alert(1)</script>');
  });
});

// Metadata is inherited down the route tree, so a canonical in the layout is
// the canonical of every page — which is how each event page once told search
// engines it was a copy of the homepage. Guarded at the source, since the
// inheritance only shows in rendered HTML.
describe('canonical addresses', () => {
  const app = join(process.cwd(), 'src/app/[locale]');
  const read = (file: string) => readFileSync(join(app, file), 'utf8');

  it('are never set by the shared layout', () => {
    expect(read('layout.tsx')).not.toMatch(/canonical\s*:|localeAlternates\(/);
  });

  it.each(STATIC_ROUTES.map((route) => route.path))('%s names itself', (path) => {
    // The calendar's filters are routes of their own, so all of them take their
    // metadata from the one module that draws them.
    const file =
      path === '/'
        ? 'page.tsx'
        : path === '/calendario'
          ? 'calendario/CalendarListing.tsx'
          : `${path.slice(1)}/page.tsx`;
    // localeAlternates is what writes the canonical now, together with the
    // page's other-language editions (see locale-alternates.test.ts). A
    // listing its query string can narrow reaches it through listingIndexing,
    // which writes the same for the whole listing and withholds it from a
    // filtered view (see filtered-listing-indexing.test.ts).
    const source = read(file);
    const namesItself = [
      `alternates: localeAlternates('${path}', params.locale)`,
      `...listingIndexing('${path}', `,
    ].some((line) => source.includes(line));
    expect(namesItself, `${file} does not name ${path} as its canonical`).toBe(true);
  });

  it.each([
    ['shows/[id]/page.tsx', 'alternates: localeAlternates(showDetailHref(show), params.locale)'],
    ['events/[id]/page.tsx', 'alternates: localeAlternates(`/events/${params.id}`, params.locale)'],
    // Both routes of a day take their metadata from the one module that draws
    // them, so the filtered view names the day as its canonical too.
    ['calendario/[date]/DateListing.tsx', 'alternates: localeAlternates(`/calendario/${date}`, locale)'],
  ])('%s names itself', (file, expected) => {
    expect(read(file)).toContain(expected);
  });
});
