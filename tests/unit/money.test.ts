import { describe, expect, it } from 'vitest';
import {
  formatTicketPrice,
  isLegacyClpMinor,
  minorUnitsToAmount,
  toMinorUnits,
} from '@/lib/money';

describe('toMinorUnits', () => {
  it('keeps CLP in whole pesos — the minor unit of a zero-decimal currency', () => {
    expect(toMinorUnits(9000, 'CLP')).toBe(9000);
    expect(toMinorUnits(12500.4, 'CLP')).toBe(12500);
  });

  it('converts decimal currencies to cents', () => {
    expect(toMinorUnits(25, 'USD')).toBe(2500);
    expect(toMinorUnits(19.99, 'USD')).toBe(1999);
  });

  it('round-trips through minorUnitsToAmount', () => {
    for (const [amount, currency] of [
      [9000, 'CLP'],
      [45000, 'CLP'],
      [19.99, 'USD'],
    ] as const) {
      expect(minorUnitsToAmount(toMinorUnits(amount, currency), currency)).toBeCloseTo(amount, 2);
    }
  });

  it('is what keeps a scraped 9.000 CLP show off a $900.000 price tag', () => {
    expect(formatTicketPrice(toMinorUnits(9000, 'CLP'), 'CLP')).toBe('$9.000');
  });
});

describe('isLegacyClpMinor', () => {
  it('flags pesos * 100 values from the seed and the old scrapers', () => {
    for (const value of [900000, 1000000, 1200000, 1500000, 1800000, 2500000, 4500000]) {
      expect(isLegacyClpMinor(value)).toBe(true);
    }
  });

  it('leaves corrected values alone, so a second repair pass is a no-op', () => {
    for (const value of [9000, 10000, 12000, 15000, 18000, 25000, 45000]) {
      expect(isLegacyClpMinor(value)).toBe(false);
    }
  });

  it('ignores free, missing and non-round prices', () => {
    expect(isLegacyClpMinor(0)).toBe(false);
    expect(isLegacyClpMinor(null)).toBe(false);
    expect(isLegacyClpMinor(undefined)).toBe(false);
    expect(isLegacyClpMinor(123456)).toBe(false);
  });

  it('honours a raised threshold', () => {
    expect(isLegacyClpMinor(150000, 2000)).toBe(false); // 1.500 CLP once divided
    expect(isLegacyClpMinor(900000, 2000)).toBe(true); // 9.000 CLP once divided
  });
});
