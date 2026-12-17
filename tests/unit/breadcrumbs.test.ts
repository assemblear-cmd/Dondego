import { describe, expect, it } from 'vitest';
import { HOME_CRUMB, landingBreadcrumbs, listingBreadcrumbs } from '@/lib/landing-copy';
import { resolveLanding } from '@/lib/landings';
import { absoluteUrl } from '@/lib/seo';
import { breadcrumbJsonLd, webSiteJsonLd } from '@/lib/structured-data';

const TODAY = '2026-12-17';

describe('landingBreadcrumbs', () => {
  it('hangs a moment or a filter directly off the homepage', () => {
    expect(landingBreadcrumbs('es', resolveLanding('hoy')!, TODAY).map((c) => c.path)).toEqual([
      '/',
      '/hoy',
    ]);
    expect(landingBreadcrumbs('es', resolveLanding('conciertos')!, TODAY)).toEqual([
      HOME_CRUMB,
      { name: 'Conciertos en Santiago', path: '/conciertos' },
    ]);
  });

  it('puts a filter at a moment under the filter itself', () => {
    const trail = landingBreadcrumbs('es', resolveLanding('conciertos', 'hoy')!, TODAY);
    expect(trail.map((c) => c.path)).toEqual(['/', '/conciertos', '/conciertos/hoy']);
    expect(trail[1].name).toBe('Conciertos');
    expect(trail[2].name).toContain('17 de diciembre');
  });
});

describe('listingBreadcrumbs', () => {
  const page = { name: 'Una obra', path: '/shows/una-obra-abc' };

  it('files a listing under the first of its categories that has a landing', () => {
    expect(listingBreadcrumbs('es', ['otros', 'obra-de-teatro', 'concierto'], page)).toEqual([
      HOME_CRUMB,
      { name: 'Conciertos', path: '/conciertos' },
      page,
    ]);
  });

  it('leaves a listing with no such category straight under the homepage', () => {
    expect(listingBreadcrumbs('es', ['networking'], page)).toEqual([HOME_CRUMB, page]);
    expect(listingBreadcrumbs('es', [], page)).toEqual([HOME_CRUMB, page]);
  });
});

describe('breadcrumbJsonLd', () => {
  it('numbers the trail from one and writes absolute addresses', () => {
    const data = breadcrumbJsonLd([HOME_CRUMB, { name: 'Conciertos', path: '/conciertos' }]);
    expect(data['@type']).toBe('BreadcrumbList');
    expect(data.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'DondeGO', item: absoluteUrl('/') },
      { '@type': 'ListItem', position: 2, name: 'Conciertos', item: absoluteUrl('/conciertos') },
    ]);
  });
});

describe('webSiteJsonLd', () => {
  it('points the search box at the results page', () => {
    const data = webSiteJsonLd('Panoramas') as {
      url: string;
      description: string;
      potentialAction: { target: { urlTemplate: string }; 'query-input': string };
    };
    expect(data.url).toBe(absoluteUrl('/'));
    expect(data.description).toBe('Panoramas');
    expect(data.potentialAction.target.urlTemplate).toBe(
      `${absoluteUrl('/events')}?query={search_term_string}`
    );
    expect(data.potentialAction['query-input']).toBe('required name=search_term_string');
  });
});
