import {
  amountFromSourceLabel,
  auditScrapedPrice,
  emptyPriceAuditTally,
  hasPriceAuditFindings,
} from '@/lib/scrapers/priceAudit';

describe('amountFromSourceLabel', () => {
  it('reads the plain wordings the Santiago sources print', () => {
    expect(amountFromSourceLabel('22000 CLP')).toBe(22000);
    expect(amountFromSourceLabel('6.300 CLP')).toBe(6300);
    expect(amountFromSourceLabel('$15.000')).toBe(15000);
    expect(amountFromSourceLabel('$1.500.000')).toBe(1500000);
  });

  it('treats dots as thousands for a zero-decimal currency, never as decimals', () => {
    // The whole bug in one assertion: "15.000 CLP" is fifteen thousand pesos.
    expect(amountFromSourceLabel('15.000 CLP', 'CLP')).toBe(15000);
    expect(amountFromSourceLabel('15.000 CLP', 'CLP')).not.toBe(15);
  });

  it('reads a decimal point where the currency has minor units', () => {
    expect(amountFromSourceLabel('19.99 USD', 'USD')).toBeCloseTo(19.99);
    expect(amountFromSourceLabel('$1,299.50', 'USD')).toBeCloseTo(1299.5);
  });

  it('takes the lower bound of a range, which is what "from" means', () => {
    expect(amountFromSourceLabel('Desde $9.000 hasta $25.000')).toBe(9000);
  });

  it('reads free wordings as zero', () => {
    expect(amountFromSourceLabel('Entrada liberada')).toBe(0);
    expect(amountFromSourceLabel('Gratis')).toBe(0);
  });

  it('survives the HTML entities that arrive in scraped labels', () => {
    expect(amountFromSourceLabel('JAZZ &#8211; 17.500 CLP')).toBe(17500);
  });

  it('returns null when the label carries no amount', () => {
    expect(amountFromSourceLabel('Por confirmar')).toBeNull();
    expect(amountFromSourceLabel('')).toBeNull();
    expect(amountFromSourceLabel(null)).toBeNull();
  });
});

describe('auditScrapedPrice', () => {
  it('confirms a parse the source agrees with', () => {
    const r = auditScrapedPrice({ priceCents: 22000, priceText: '22000 CLP', currency: 'CLP' });
    expect(r.verdict).toBe('ok');
    expect(r.priceCents).toBe(22000);
    expect(r.reason).toBeNull();
  });

  it('corrects the pesos x 100 regression back to what the source printed', () => {
    // The exact row that reached production: LO PEOR DE EBER LEDUEÑA.
    const r = auditScrapedPrice({ priceCents: 2200000, priceText: '22000 CLP', currency: 'CLP' });
    expect(r.verdict).toBe('corrected');
    expect(r.priceCents).toBe(22000);
    expect(r.reason).toContain('100x');
  });

  it('corrects it when the label uses thousands separators too', () => {
    const r = auditScrapedPrice({ priceCents: 630000, priceText: '6.300 CLP', currency: 'CLP' });
    expect(r.verdict).toBe('corrected');
    expect(r.priceCents).toBe(6300);
  });

  it('drops a price the source contradicts some other way', () => {
    const r = auditScrapedPrice({ priceCents: 45000, priceText: '12.000 CLP', currency: 'CLP' });
    expect(r.verdict).toBe('rejected');
    expect(r.priceCents).toBeNull();
    // The wording survives so the card still shows what the site said.
    expect(r.priceText).toBe('12.000 CLP');
  });

  it('drops an implausible price when no label can vouch for it', () => {
    const r = auditScrapedPrice({ priceCents: 3_000_000, priceText: null, currency: 'CLP' });
    expect(r.verdict).toBe('rejected');
    expect(r.priceCents).toBeNull();
  });

  it('leaves a plausible unlabelled price alone but marks it unverified', () => {
    const r = auditScrapedPrice({ priceCents: 15000, priceText: 'Por confirmar', currency: 'CLP' });
    expect(r.verdict).toBe('unverified');
    expect(r.priceCents).toBe(15000);
  });

  it('never invents a price from a label alone', () => {
    const r = auditScrapedPrice({ priceCents: null, priceText: '22000 CLP', currency: 'CLP' });
    expect(r.verdict).toBe('unverified');
    expect(r.priceCents).toBeNull();
  });

  it('agrees that free is free', () => {
    const r = auditScrapedPrice({ priceCents: 0, priceText: 'Entrada liberada', currency: 'CLP' });
    expect(r.verdict).toBe('ok');
    expect(r.priceCents).toBe(0);
  });

  it('rejects a negative amount outright', () => {
    const r = auditScrapedPrice({ priceCents: -500, priceText: null, currency: 'CLP' });
    expect(r.verdict).toBe('rejected');
    expect(r.priceCents).toBeNull();
  });

  it('holds a non-CLP price to its own currency rules', () => {
    const ok = auditScrapedPrice({ priceCents: 1999, priceText: '19.99 USD', currency: 'USD' });
    expect(ok.verdict).toBe('ok');

    const inflated = auditScrapedPrice({
      priceCents: 199900,
      priceText: '19.99 USD',
      currency: 'USD',
    });
    expect(inflated.verdict).toBe('corrected');
    expect(inflated.priceCents).toBe(1999);
  });

  it('is idempotent: a corrected value passes cleanly on the next scrape', () => {
    const first = auditScrapedPrice({ priceCents: 2200000, priceText: '22000 CLP' });
    const second = auditScrapedPrice({ priceCents: first.priceCents, priceText: first.priceText });
    expect(second.verdict).toBe('ok');
    expect(second.priceCents).toBe(22000);
  });
});

describe('price audit tally', () => {
  it('starts empty and reports nothing to look at', () => {
    const tally = emptyPriceAuditTally();
    expect(tally).toEqual({ ok: 0, corrected: 0, rejected: 0, unverified: 0 });
    expect(hasPriceAuditFindings(tally)).toBe(false);
  });

  it('flags a run that corrected or dropped anything', () => {
    expect(hasPriceAuditFindings({ ok: 10, corrected: 1, rejected: 0, unverified: 3 })).toBe(true);
    expect(hasPriceAuditFindings({ ok: 10, corrected: 0, rejected: 2, unverified: 3 })).toBe(true);
    // Unverified alone is normal — plenty of sources print no amount at all.
    expect(hasPriceAuditFindings({ ok: 10, corrected: 0, rejected: 0, unverified: 40 })).toBe(false);
  });
});
