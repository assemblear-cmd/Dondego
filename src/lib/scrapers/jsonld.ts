// ---- Generic JSON-LD Event extractor --------------------------------------
// Many theater / ticketing sites embed schema.org Event data in
// <script type="application/ld+json">. This pulls those out and is the default
// strategy a per-theater adapter reuses by pointing it at a cartelera URL.
// Sites without JSON-LD yield [] until a bespoke parser is added.
//
// It lives in its own module rather than in scrapers/index.ts so a bespoke
// adapter (see fever.ts, which follows a listing's ItemList to the pages that
// *do* carry Event markup) can reuse it without importing the orchestrator
// that imports the adapter back.

import { amountToMinorUnits } from '@/lib/money';

import { isoToInstant } from './dates';
import { asArray } from './html';
import { fetchTextTolerantOfChain } from './http';
import type { ScrapedShow } from './types';

function parsePrice(offers: any): { priceCents: number | null; priceText: string | null; currency: string } {
  const offer = asArray(offers)[0];
  if (!offer) return { priceCents: null, priceText: null, currency: 'CLP' };
  const raw = offer.price ?? offer.lowPrice;
  const currency = offer.priceCurrency ?? 'CLP';
  if (raw == null) return { priceCents: null, priceText: null, currency };
  const num = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/[^\d.]/g, ''));
  // Ticketplus writes 0 for an event with nothing left on sale. That is not a
  // free event, and "Gratis" would send people to a door they cannot pass.
  if (num === 0 && /(?:outofstock|soldout)$/i.test(String(offer.availability ?? ''))) {
    return { priceCents: null, priceText: null, currency };
  }
  if (!isFinite(num)) return { priceCents: null, priceText: String(raw), currency };
  // Stored in the currency's minor units — whole pesos for CLP, cents for USD.
  return { priceCents: amountToMinorUnits(num, currency), priceText: `${num} ${currency}`, currency };
}

export function nodeToShow(node: any, pageUrl: string): ScrapedShow | null {
  const types = asArray(node['@type']).map((t) => String(t).toLowerCase());
  if (!types.some((t) => t.includes('event')) || !node.name) return null;

  const url = node.url ?? node['@id'] ?? pageUrl;
  const start = node.startDate ? isoToInstant(String(node.startDate)) : null;
  const end = node.endDate ? isoToInstant(String(node.endDate)) : null;
  const location = asArray(node.location)[0];
  const image = asArray(node.image)[0];
  const { priceCents, priceText, currency } = parsePrice(node.offers);

  return {
    externalId: String(url),
    title: String(node.name).trim(),
    description: node.description ? String(node.description).slice(0, 2000) : null,
    startsAt: start && !isNaN(start.getTime()) ? start : null,
    endsAt: end && !isNaN(end.getTime()) ? end : null,
    venue: location?.name ? String(location.name) : null,
    category: 'teatro',
    schemaTypes: types,
    priceText,
    priceCents,
    currency,
    sourceUrl: typeof url === 'string' ? url : null,
    imageUrl: typeof image === 'string' ? image : (image?.url ?? null),
  };
}

/** Every JSON-LD node on the page, whether written as one node, an array or a @graph. */
export function jsonLdNodes(html: string): any[] {
  const blocks = [
    ...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi),
  ];
  const nodes: any[] = [];
  for (const m of blocks) {
    let data: any;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      continue; // skip malformed blocks
    }
    nodes.push(...asArray(data).flatMap((d: any) => (d?.['@graph'] ? asArray(d['@graph']) : [d])));
  }
  return nodes;
}

export function extractJsonLdEventsFromHtml(html: string, pageUrl: string): ScrapedShow[] {
  const shows: ScrapedShow[] = [];
  for (const node of jsonLdNodes(html)) {
    const show = nodeToShow(node, pageUrl);
    if (show) shows.push(show);
  }
  // Dedup by externalId.
  return [...new Map(shows.map((s) => [s.externalId, s])).values()];
}

export async function extractJsonLdEvents(pageUrl: string): Promise<ScrapedShow[]> {
  // Chain-tolerant because this is the adapter every unmapped venue falls back
  // to, and a site that forgot to send its intermediate certificate is exactly
  // the kind of source that ends up here rather than with a bespoke parser.
  return extractJsonLdEventsFromHtml(await fetchTextTolerantOfChain(pageUrl), pageUrl);
}
