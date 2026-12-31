import { describe, expect, it } from 'vitest';
import { withAuditedFacts } from '@/lib/scrapers/auditedFacts';
import type { ScrapedShow } from '@/lib/scrapers/types';

const scraped = (over: Partial<ScrapedShow>): ScrapedShow =>
  ({ externalId: 'x', title: 'Un evento', ...over }) as ScrapedShow;

describe('withAuditedFacts', () => {
  it('corrects the listing it is about, however its address is written', () => {
    const show = scraped({
      externalId: 'https://www.puntoticket.com/anyma-2026/',
      startsAt: new Date('2026-12-31T22:00:00Z'),
    });
    expect(withAuditedFacts(show).startsAt).toEqual(new Date('2026-12-31T23:00:00Z'));
  });

  it('can take a price away: nothing on sale is not free', () => {
    const show = scraped({
      externalId: 'https://ticketplus.cl/events/ALTITUD-2027',
      priceCents: 0,
      priceText: '0 CLP',
    });
    expect(withAuditedFacts(show)).toMatchObject({ priceCents: null, priceText: null });
  });

  it('leaves every other listing exactly as the source gave it', () => {
    const show = scraped({ externalId: 'https://ticketplus.cl/events/otro', priceCents: 0 });
    expect(withAuditedFacts(show)).toBe(show);
  });
});
