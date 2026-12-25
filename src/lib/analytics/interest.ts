import { minorUnitsToAmount } from '@/lib/money';
import { listedCategories } from '@/lib/taxonomy';

// What an event is, told to Google Analytics along with the visit.
//
// Analytics knows which page was opened and that a link left the site. It does
// not know that the page was a concert in Ñuñoa for under $10.000, so it cannot
// say what the people who come here are interested in. Two events carry that:
// one when an event's page is opened, one when its ticket link is.
//
// Groups only: nothing here says who the visitor is, and the labels are the
// same for everybody who opens the page. They are worked out on the server;
// src/components/analytics/EventInterest.tsx sends them.

/**
 * The names the labels are filed under. Analytics shows a label in its reports
 * once a custom dimension with this exact name is registered in the property,
 * and only from that day on, so renaming one starts its history over.
 */
export type InterestLabels = {
  /** An EVENT_CATEGORIES slug: the first one the event is filed under. */
  event_topic: string;
  /** A comuna's slug (src/lib/comunas.ts). */
  event_comuna: string;
  event_price: string;
};

/**
 * Written out rather than left empty: Analytics prints an absent label as
 * "(not set)", the same as for a visit from before there were labels.
 */
const UNKNOWN = 'sin-dato';

/** Each up to its limit, not including it — the rule of the "Menos de $10.000"
 *  collection, which the first of them is. */
const PRICE_BANDS: readonly [limit: number, label: string][] = [
  [10_000, 'menos-de-10000'],
  [20_000, '10000-20000'],
  [50_000, '20000-50000'],
];

type PricedShow = { isFree?: boolean; priceCents: number | null; currency: string };

function priceBand({ isFree, priceCents, currency }: PricedShow): string {
  if (isFree) return 'gratis';
  if (priceCents == null || currency.toUpperCase() !== 'CLP') return UNKNOWN;
  const pesos = minorUnitsToAmount(priceCents, currency);
  return PRICE_BANDS.find(([limit]) => pesos < limit)?.[1] ?? 'desde-50000';
}

export function interestLabels(
  show: PricedShow & { categories: readonly string[] },
  comuna: string | null
): InterestLabels {
  return {
    event_topic: listedCategories(show.categories)[0],
    event_comuna: comuna ?? UNKNOWN,
    event_price: priceBand(show),
  };
}
