import {
  amountToMinorUnits,
  formatMoney,
  formatPriceLabel,
  isZeroDecimal,
  minorUnitsToAmount,
} from '@/lib/money';

describe('isZeroDecimal', () => {
  it('knows which currencies have no minor unit', () => {
    expect(isZeroDecimal('CLP')).toBe(true);
    expect(isZeroDecimal('clp')).toBe(true);
    expect(isZeroDecimal('USD')).toBe(false);
  });
});

describe('amountToMinorUnits', () => {
  it('stores a CLP amount as whole pesos, not pesos times 100', () => {
    expect(amountToMinorUnits(15000, 'CLP')).toBe(15000);
  });

  it('stores a USD amount as cents', () => {
    expect(amountToMinorUnits(25.5, 'USD')).toBe(2550);
  });

  it('round-trips with minorUnitsToAmount', () => {
    expect(minorUnitsToAmount(amountToMinorUnits(15000, 'CLP'), 'CLP')).toBe(15000);
    expect(minorUnitsToAmount(amountToMinorUnits(19.99, 'USD'), 'USD')).toBeCloseTo(19.99);
  });
});

describe('formatMoney', () => {
  it('renders CLP without decimals', () => {
    expect(formatMoney(15000, 'CLP')).toBe('$15.000');
  });

  it('renders USD from cents', () => {
    expect(formatMoney(2500, 'USD')).toBe('$25.00');
  });
});

describe('formatPriceLabel', () => {
  it('renders a CLP ticket at its face value', () => {
    // A 15.000 peso ticket must not read as $1.500.000.
    expect(formatPriceLabel(15000, 'CLP')).toBe('$15.000');
  });

  it('renders the same amount identically for tickets and scraped listings', () => {
    // The feed reads TicketType.priceCents, the cartelera reads Show.priceCents;
    // both are minor units, so one amount can only have one label.
    expect(formatPriceLabel(9000, 'CLP', { freeLabel: 'Gratis' })).toBe(
      formatPriceLabel(9000, 'CLP')
    );
  });

  it('uses the free label for zero and negative amounts', () => {
    expect(formatPriceLabel(0, 'CLP', { freeLabel: 'Gratis' })).toBe('Gratis');
    expect(formatPriceLabel(-100, 'CLP', { freeLabel: 'Gratis' })).toBe('Gratis');
  });

  it('falls back to the source wording when no price was parsed', () => {
    expect(formatPriceLabel(null, 'CLP', { fallbackText: 'Desde $12.000' })).toBe(
      'Desde $12.000'
    );
    expect(formatPriceLabel(null, 'CLP')).toBe('');
  });

  it('hides unknown-price placeholders', () => {
    expect(formatPriceLabel(null, 'CLP', { fallbackText: 'Price TBA' })).toBe('');
    expect(formatPriceLabel(null, 'CLP', { fallbackText: 'Precio por confirmar' })).toBe('');
  });

  it('normalizes explicit free source wording and zero CLP to Free', () => {
    expect(formatPriceLabel(null, 'CLP', { fallbackText: 'Entrada liberada' })).toBe('Free');
    expect(formatPriceLabel(null, 'CLP', { fallbackText: '0 CLP' })).toBe('Free');
    expect(formatPriceLabel(null, 'CLP', { fallbackText: 'Gratis', freeLabel: 'Gratis' })).toBe(
      'Gratis'
    );
  });

  it('keeps non-CLP amounts in their own minor units', () => {
    expect(formatPriceLabel(2500, 'USD')).toBe('$25.00');
  });
});
