import { describe, expect, it } from 'vitest';
import { listedShowHref, showDetailHref, sourceSiteName } from '@/lib/event-href';
import { toEventCategory } from '@/lib/event-categories';

describe('listedShowHref', () => {
  // The whole point of the intermediate page: a click never leaves DondeGO.
  it('sends a scraped listing to its page here, not to the source', () => {
    expect(
      listedShowHref({ id: 'show-1', sourceUrl: 'https://ticketplus.cl/events/concierto-n-15' })
    ).toBe('/shows/show-1');
  });

  it('keeps native events on their own page', () => {
    expect(listedShowHref({ id: 'evt-1', sourceUrl: '/events/evt-1' })).toBe('/events/evt-1');
  });

  it('has a page even for a listing with no source link', () => {
    expect(listedShowHref({ id: 'show-2', sourceUrl: null })).toBe('/shows/show-2');
  });
});

describe('showDetailHref', () => {
  it('is the /shows route', () => {
    expect(showDetailHref({ id: 'abc' })).toBe('/shows/abc');
  });
});

describe('sourceSiteName', () => {
  it('names the site a reader is about to be sent to', () => {
    expect(sourceSiteName('https://www.municipal.cl/espectaculos/hamlet')).toBe('municipal.cl');
    expect(sourceSiteName('https://ticketplus.cl/events/x')).toBe('ticketplus.cl');
  });

  it('is null when there is no site to name', () => {
    expect(sourceSiteName(null)).toBeNull();
    expect(sourceSiteName('   ')).toBeNull();
    expect(sourceSiteName('/events/evt-1')).toBeNull();
    expect(sourceSiteName('not a url')).toBeNull();
  });
});

describe('toEventCategory', () => {
  it('passes a taxonomy slug through', () => {
    expect(toEventCategory('concierto')).toBe('concierto');
  });

  // The homepage strips still link with the old vocabulary; those links have
  // to keep landing on something.
  it('translates the legacy slugs the homepage still links with', () => {
    expect(toEventCategory('music')).toBe('concierto');
    expect(toEventCategory('performing-visual-arts')).toBe('obra-de-teatro');
    expect(toEventCategory('food-drink')).toBe('gastronomia');
  });

  it('is no filter at all for anything else', () => {
    expect(toEventCategory('made-up')).toBeUndefined();
    expect(toEventCategory(undefined)).toBeUndefined();
    expect(toEventCategory('')).toBeUndefined();
  });
});
