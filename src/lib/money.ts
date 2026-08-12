// Money helpers. Every stored amount — TicketType.priceCents, Show.priceCents,
// the ledger's *Clp columns — is in currency minor units: whole pesos for CLP
// (zero-decimal), cents for USD (legacy demo data). Internal ledger tokens are
// 1 token = 1 CLP.

const ZERO_DECIMAL_CURRENCIES = new Set(['CLP', 'JPY', 'KRW', 'VND']);

const FREE_PRICE_WORDING = /liberad|gratis|gratuit|entrada\s+libre|sin\s+costo|\bfree\b/i;
const UNKNOWN_PRICE_WORDING =
  /^(?:price\s*)?(?:tba|to\s+be\s+announced)|^(?:precio\s+)?por\s+confirmar|^consultar(?:\s+en\s+boleter[ií]a)?/i;

/** Source wording that explicitly says admission costs nothing. */
export function sourcePriceIsFree(text: string | null | undefined): boolean {
  const value = text?.trim();
  if (!value) return false;
  if (FREE_PRICE_WORDING.test(value)) return true;
  return /(?:^|[^\d])0(?:[.,]0+)?\s*(?:CLP)?(?:\s|$)/i.test(value);
}

/** Placeholder wording that carries no usable price and must stay invisible. */
export function sourcePriceIsUnknown(text: string | null | undefined): boolean {
  const value = text?.trim();
  return !!value && UNKNOWN_PRICE_WORDING.test(value);
}

export function isZeroDecimal(currency: string): boolean {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase());
}

export function minorUnitsToAmount(minor: number, currency: string): number {
  return isZeroDecimal(currency) ? minor : minor / 100;
}

/**
 * Whether a stored CLP amount looks like a legacy pesos × 100 value, written
 * back when the column was read as cents. The repair script and anything else
 * that has to spot one share this deliberately conservative rule.
 *
 * A legacy value is a multiple of 100 and, once corrected, still at least
 * `minAmount` pesos — so the fix is a no-op on a second pass, and hand-entered
 * prices below the bound are never touched. Genuine prices above it that are
 * round hundreds do match, which is why the script prints every row for review
 * before it writes anything.
 */
export function isLegacyClpMinor(minor: number | null | undefined, minAmount = 1000): boolean {
  if (minor == null || minor <= 0) return false;
  return minor % 100 === 0 && minor / 100 >= minAmount;
}

/**
 * Inverse of minorUnitsToAmount: turns an amount as a human writes it (a
 * scraped "15.000", an organizer's 25.5) into storage units. Scrapers and
 * write paths go through this instead of a blanket `* 100`, which would
 * inflate every zero-decimal price by a factor of 100.
 */
export function amountToMinorUnits(amount: number, currency: string): number {
  return Math.round(isZeroDecimal(currency) ? amount : amount * 100);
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

/**
 * The one price formatter for anything a visitor reads — feed rows, cards,
 * theater listings, the mobile API — so the same amount never renders two ways
 * depending on the surface it lands on. `null` means "no parsed price": an
 * explicit free source label becomes Free, a TBA placeholder disappears, and
 * other useful source wording survives. Zero or less is always free.
 */
export function formatPriceLabel(
  minor: number | null | undefined,
  currency = 'CLP',
  options: { freeLabel?: string; fallbackText?: string | null } = {}
): string {
  const { freeLabel = 'Free', fallbackText = null } = options;
  if (minor != null) {
    if (minor <= 0) return freeLabel;
    return formatMoney(minor, currency);
  }

  const fallback = fallbackText?.trim() ?? '';
  if (!fallback || sourcePriceIsUnknown(fallback)) return '';
  if (sourcePriceIsFree(fallback)) return freeLabel;
  return fallback;
}
