import { amountToMinorUnits, isZeroDecimal, minorUnitsToAmount } from '@/lib/money';

// Price gate between a scraper's parse and the Show row it becomes.
//
// A scraper produces two independent readings of the same price: `priceCents`,
// a number it parsed out of markup, and `priceText`, the wording the site
// actually printed. When they disagree the parse is wrong — that is how a
// 22.000 CLP comedy ticket once reached the catalogue as 2.200.000, its label
// still reading "22000 CLP" all along. This module makes them agree before the
// row is written, or drops the number and keeps only the wording.
//
// The check is deliberately one-directional: the label is the witness, never
// the source. A label that cannot be read leaves the parse standing (subject to
// a plausibility ceiling); it never invents a price of its own.

/**
 * What happened to a scraped price when it was checked against the source.
 *
 * - `ok` — the parsed number matches the label the site printed.
 * - `corrected` — the parse was off by exactly the pesos × 100 factor that the
 *   pre-2026-07-31 writers introduced; the label won.
 * - `rejected` — parse and label disagree some other way, or the amount is not
 *   plausible for the currency. The number is dropped; the wording survives so
 *   the UI still shows what the source said.
 * - `unverified` — nothing to check against: no parsed number, or a label with
 *   no amount in it. The parse (if any) stands.
 */
export type PriceVerdict = 'ok' | 'corrected' | 'rejected' | 'unverified';

export interface PriceAuditInput {
  priceCents?: number | null;
  priceText?: string | null;
  currency?: string;
}

export interface PriceAuditResult {
  /** The value to store: the parse, the label's correction, or null. */
  priceCents: number | null;
  priceText: string | null;
  verdict: PriceVerdict;
  /** Why, for the scrape report. Null when there is nothing to report. */
  reason: string | null;
}

/**
 * Ceiling for a price with no label to check it against, in minor units. Set
 * per currency rather than globally: the only honest bound is one someone has
 * looked at the catalogue to pick. A currency absent from this map is not
 * bounded — an invented limit would drop real prices.
 *
 * CLP: 1.000.000 pesos is roughly USD 1.000. The dearest real ticket in the
 * Santiago sources is a five-figure sum, so anything past this is a parse bug,
 * and the × 100 shape of the known bug clears it by an order of magnitude.
 */
const MAX_PLAUSIBLE_MINOR: Record<string, number> = {
  CLP: 1_000_000,
};

/** Wordings that state a price of zero instead of printing a number. */
const FREE_WORDING = /liberad|gratis|gratuit|entrada\s+libre|sin\s+costo|\bfree\b/i;

function decodeEntities(text: string): string {
  return text.replace(/&#\d+;/g, ' ').replace(/&[a-z]+;/gi, ' ');
}

/**
 * Reads the amount out of a source's own price wording — "22000 CLP",
 * "$15.000", "Desde $9.000", "Entrada liberada". Returns null when the label
 * carries no amount ("Por confirmar", "Consultar en boletería"), which is not
 * an error: it just means this row has no witness.
 *
 * Separators are read by currency, not by guesswork. For a zero-decimal
 * currency every `.` and `,` groups thousands, so "15.000" is fifteen thousand
 * pesos and never fifteen. Elsewhere a trailing separator with exactly two
 * digits behind it is the decimal point.
 */
export function amountFromSourceLabel(
  label: string | null | undefined,
  currency = 'CLP'
): number | null {
  if (!label) return null;
  const text = decodeEntities(label);
  const match = text.match(/\d[\d.,\s]*/);
  if (!match) return FREE_WORDING.test(text) ? 0 : null;

  const cleaned = match[0].replace(/[^\d.,]/g, '').replace(/[.,]+$/, '');
  if (!cleaned) return null;

  if (isZeroDecimal(currency)) {
    const digits = cleaned.replace(/[.,]/g, '');
    const value = Number(digits);
    return digits && Number.isFinite(value) ? value : null;
  }

  const withDecimals = cleaned.match(/^(.*)[.,](\d{2})$/);
  if (withDecimals) {
    const whole = withDecimals[1].replace(/[.,]/g, '') || '0';
    const value = Number(`${whole}.${withDecimals[2]}`);
    return Number.isFinite(value) ? value : null;
  }

  const value = Number(cleaned.replace(/[.,]/g, ''));
  return Number.isFinite(value) ? value : null;
}

function sameAmount(a: number, b: number, currency: string): boolean {
  return isZeroDecimal(currency) ? a === b : Math.abs(a - b) < 0.005;
}

function money(amount: number, currency: string): string {
  const locale = isZeroDecimal(currency) ? 'es-CL' : 'en-US';
  return `${new Intl.NumberFormat(locale).format(amount)} ${currency}`;
}

/**
 * Checks one scraped price against the source's wording and returns the value
 * that should be stored. Pure: callers decide what to do with the verdict.
 */
export function auditScrapedPrice(input: PriceAuditInput): PriceAuditResult {
  const currency = (input.currency ?? 'CLP').toUpperCase();
  const priceText = input.priceText ?? null;
  const parsed = input.priceCents ?? null;

  if (parsed == null) {
    return { priceCents: null, priceText, verdict: 'unverified', reason: null };
  }

  if (!Number.isFinite(parsed) || parsed < 0) {
    return {
      priceCents: null,
      priceText,
      verdict: 'rejected',
      reason: `not a usable amount: ${parsed}`,
    };
  }

  const parsedAmount = minorUnitsToAmount(parsed, currency);
  const labelAmount = amountFromSourceLabel(priceText, currency);

  if (labelAmount != null) {
    if (sameAmount(labelAmount, parsedAmount, currency)) {
      return { priceCents: parsed, priceText, verdict: 'ok', reason: null };
    }

    // The known regression shape: the parse is the label times a hundred.
    // Correcting rather than dropping keeps a real price on the card, and the
    // verdict is counted so a scraper that starts doing this again shows up in
    // the scrape report instead of being quietly patched over.
    if (labelAmount > 0 && Math.abs(parsedAmount / labelAmount - 100) < 0.005) {
      return {
        priceCents: amountToMinorUnits(labelAmount, currency),
        priceText,
        verdict: 'corrected',
        reason:
          `parsed ${money(parsedAmount, currency)} is 100x the source's ` +
          `"${priceText}" — stored ${money(labelAmount, currency)}`,
      };
    }

    return {
      priceCents: null,
      priceText,
      verdict: 'rejected',
      reason:
        `parsed ${money(parsedAmount, currency)} contradicts the source's ` +
        `"${priceText}" (${money(labelAmount, currency)}) — price dropped`,
    };
  }

  const ceiling = MAX_PLAUSIBLE_MINOR[currency];
  if (ceiling != null && parsed > ceiling) {
    return {
      priceCents: null,
      priceText,
      verdict: 'rejected',
      reason:
        `parsed ${money(parsedAmount, currency)} exceeds the plausible ` +
        `${money(minorUnitsToAmount(ceiling, currency), currency)} and the ` +
        `source printed no amount to check it against — price dropped`,
    };
  }

  return { priceCents: parsed, priceText, verdict: 'unverified', reason: null };
}

export interface PriceAuditTally {
  ok: number;
  corrected: number;
  rejected: number;
  unverified: number;
}

export function emptyPriceAuditTally(): PriceAuditTally {
  return { ok: 0, corrected: 0, rejected: 0, unverified: 0 };
}

/** True when the run turned up something a human should look at. */
export function hasPriceAuditFindings(tally: PriceAuditTally): boolean {
  return tally.corrected > 0 || tally.rejected > 0;
}
