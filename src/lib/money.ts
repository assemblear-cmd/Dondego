// Money helpers for the organizer/commerce module. Amounts are stored in
// currency minor units: whole pesos for CLP (zero-decimal), cents for USD
// (legacy demo data). Internal ledger tokens are 1 token = 1 CLP.

const ZERO_DECIMAL_CURRENCIES = new Set(['CLP', 'JPY', 'KRW', 'VND']);

export function isZeroDecimal(currency: string): boolean {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase());
}

export function minorUnitsToAmount(minor: number, currency: string): number {
  return isZeroDecimal(currency) ? minor : minor / 100;
}

/**
 * Amount as printed by a source ("12.000", 12000) → storable minor units.
 * The inverse of `minorUnitsToAmount`: for CLP the minor unit IS the peso, so
 * multiplying by 100 here is what made scraped and seeded prices render a
 * hundred times too high.
 */
export function toMinorUnits(amount: number, currency = 'CLP'): number {
  return Math.round(isZeroDecimal(currency) ? amount : amount * 100);
}

/**
 * Rows written before `toMinorUnits` existed hold CLP as pesos × 100. They are
 * repaired in the database (`npm run db:fix-clp-prices`), not on read: this
 * predicate is the shared, deliberately conservative rule for spotting one.
 *
 * A legacy value is a multiple of 100 and, once corrected, still at least
 * `minAmount` pesos — so the fix is a no-op on a second pass, and hand-entered
 * prices below the bound are never touched. Genuine prices above it that are
 * round hundreds do match, which is why the repair script prints every row for
 * review before it writes anything.
 */
export function isLegacyClpMinor(minor: number | null | undefined, minAmount = 1000): boolean {
  if (minor == null || minor <= 0) return false;
  return minor % 100 === 0 && minor / 100 >= minAmount;
}

export function formatMoney(minor: number, currency = 'CLP'): string {
  const upper = currency.toUpperCase();
  const locale = upper === 'CLP' ? 'es-CL' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: upper,
    maximumFractionDigits: isZeroDecimal(upper) ? 0 : 2,
  }).format(minorUnitsToAmount(minor, upper));
}

/** Ticket-price display: 0 renders as "Free". */
export function formatTicketPrice(minor: number, currency = 'CLP'): string {
  if (minor <= 0) return 'Free';
  return formatMoney(minor, currency);
}
