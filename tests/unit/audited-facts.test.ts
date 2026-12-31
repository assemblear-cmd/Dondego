import { describe, expect, it } from 'vitest';
import { isKnownCancelled, withAuditedFacts } from '@/lib/scrapers/auditedFacts';
import { nodeToShow } from '@/lib/scrapers/jsonld';
import type { ScrapedShow } from '@/lib/scrapers/types';

const scraped = (over: Partial<ScrapedShow>): ScrapedShow =>
  ({ externalId: 'x', title: 'Un evento', ...over }) as ScrapedShow;

describe('withAuditedFacts', () => {
  it('corrects the listing it is about, however its address is written', () => {
    const startsAt = new Date('2026-12-31T22:00:00Z');
    const show = scraped({ externalId: 'https://www.puntoticket.com/anyma-2026/', startsAt });
    expect(withAuditedFacts(show)).toMatchObject({
      startsAt,
      endsAt: new Date('2027-01-01T10:00:00Z'),
      priceCents: 81550,
    });
  });

  it('leaves every other listing exactly as the source gave it', () => {
    const show = scraped({ externalId: 'https://ticketplus.cl/events/otro', priceCents: 0 });
    expect(withAuditedFacts(show)).toBe(show);
  });
});

describe('isKnownCancelled', () => {
  it('knows both addresses of a cancelled concert, and nothing else', () => {
    for (const externalId of [
      'https://www.puntoticket.com/los-mirlos-ano-nuevo',
      'https://www.puntoticket.com/evento/los-mirlos-teatro-coliseo-dic-2026',
    ]) {
      expect(isKnownCancelled(scraped({ externalId }))).toBe(true);
    }
    expect(isKnownCancelled(scraped({ externalId: 'https://www.puntoticket.com/otro' }))).toBe(false);
  });
});

describe('a price of 0 in the markup', () => {
  const node = (availability: string) => ({
    '@type': 'Event',
    name: 'Una fiesta',
    url: 'https://ticketplus.cl/events/una-fiesta',
    offers: { price: '0', priceCurrency: 'CLP', availability },
  });

  it('is free while there are tickets, and unknown when there are none', () => {
    expect(nodeToShow(node('https://schema.org/InStock'), '')?.priceCents).toBe(0);
    expect(nodeToShow(node('https://schema.org/OutOfStock'), '')).toMatchObject({
      priceCents: null,
      priceText: null,
    });
    expect(nodeToShow(node('OutOfStock'), '')?.priceCents).toBeNull();
  });
});
