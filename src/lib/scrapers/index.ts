import { prisma } from '@/lib/prisma';
import { hasDirectLink } from '@/lib/data/showQuery';
import { amountToMinorUnits } from '@/lib/money';
import {
  auditScrapedPrice,
  emptyPriceAuditTally,
  type PriceAuditTally,
} from '@/lib/scrapers/priceAudit';
import { eventCategoriesFrom, normalizeEventCategories } from '@/lib/taxonomy';

// A single repertoire entry as pulled from a theater's site, before it is
// persisted as a Show row.
export interface ScrapedShow {
  externalId: string;
  title: string;
  description?: string | null;
  startsAt?: Date | null;
  endsAt?: Date | null;
  venue?: string | null;
  category?: string | null;
  // Controlled event-type slugs (see src/lib/taxonomy.ts). Optional: when an
  // adapter omits it — or only manages `otros` — runScrape derives it from
  // every signal the listing and its source carry.
  categories?: string[] | null;
  // schema.org @type values as published by the source ("MusicEvent"). Kept so
  // a source that says what its events are is believed over guesswork.
  schemaTypes?: string[] | null;
  priceText?: string | null;
  priceCents?: number | null;
  currency?: string;
  sourceUrl?: string | null;
  imageUrl?: string | null;
}

export interface TheaterScraper {
  key: string;
  fetchShows(theater: { website: string; eventSources?: string[] }): Promise<ScrapedShow[]>;
}

// ---- Generic JSON-LD Event extractor --------------------------------------
// Many theater / ticketing sites embed schema.org Event data in
// <script type="application/ld+json">. This pulls those out and is the default
// strategy a per-theater adapter reuses by pointing it at a cartelera URL.
// Sites without JSON-LD yield [] until a bespoke parser is added.

function asArray<T>(v: T | T[] | undefined | null): T[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

function parsePrice(offers: any): { priceCents: number | null; priceText: string | null; currency: string } {
  const offer = asArray(offers)[0];
  if (!offer) return { priceCents: null, priceText: null, currency: 'CLP' };
  const raw = offer.price ?? offer.lowPrice;
  const currency = offer.priceCurrency ?? 'CLP';
  if (raw == null) return { priceCents: null, priceText: null, currency };
  const num = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/[^\d.]/g, ''));
  if (!isFinite(num)) return { priceCents: null, priceText: String(raw), currency };
  // Stored in the currency's minor units — whole pesos for CLP, cents for USD.
  return { priceCents: amountToMinorUnits(num, currency), priceText: `${num} ${currency}`, currency };
}

function nodeToShow(node: any, pageUrl: string): ScrapedShow | null {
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

export function extractJsonLdEventsFromHtml(html: string, pageUrl: string): ScrapedShow[] {
  const blocks = [
    ...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi),
  ];
  const shows: ScrapedShow[] = [];
  for (const m of blocks) {
    let data: any;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      continue; // skip malformed blocks
    }
    // JSON-LD may be a single node, an array, or a @graph container.
    const nodes = asArray(data).flatMap((d: any) => (d['@graph'] ? asArray(d['@graph']) : [d]));
    for (const node of nodes) {
      const show = nodeToShow(node, pageUrl);
      if (show) shows.push(show);
    }
  }
  // Dedup by externalId.
  return [...new Map(shows.map((s) => [s.externalId, s])).values()];
}

export async function extractJsonLdEvents(pageUrl: string): Promise<ScrapedShow[]> {
  const res = await fetch(pageUrl, {
    headers: {
      'user-agent': 'AfishaBot/1.0 (+https://expresscarwash.cl; theater repertoire aggregator)',
    },
    cache: 'no-store',
    // A hung host must never stall the whole scan.
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${pageUrl}`);
  return extractJsonLdEventsFromHtml(await res.text(), pageUrl);
}

// ---- Generic JSON-LD fallback adapter ---------------------------------------
// Default for every venue without a bespoke adapter: harvests schema.org Event
// JSON-LD from the venue's eventSources (falling back to the website). Sites
// without JSON-LD simply yield 0 shows until a bespoke parser is written, so
// running it against all sources is safe. Categorisation is left to runScrape,
// which sees the source venue as well as the listing.
export const genericJsonLdScraper: TheaterScraper = {
  key: 'jsonld',
  async fetchShows(theater) {
    const urls = [
      ...new Set([...(theater.eventSources ?? []), theater.website].filter(Boolean)),
    ].slice(0, 3);

    const shows: ScrapedShow[] = [];
    const failures: string[] = [];
    for (const url of urls) {
      try {
        shows.push(...(await extractJsonLdEvents(url)));
      } catch (e) {
        // One unreachable/blocked URL never hides the venue's other sources, so
        // the loop carries on — but the error is kept rather than swallowed.
        failures.push(`${url}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    // A venue every one of whose URLs refused to answer is broken, not merely
    // unmarked. Returning 0 shows for both made a dead host (a typo, an expired
    // domain) indistinguishable from a live site that carries no JSON-LD, and
    // the dead one then sat in the report as `EMPTY` until someone checked it by
    // hand. Failing loudly files it under `FAILING` with the reason attached.
    if (urls.length > 0 && failures.length === urls.length) {
      throw new Error(`all ${urls.length} source URL(s) unreachable — ${failures.join('; ')}`);
    }

    return [...new Map(shows.map((s) => [s.externalId, s])).values()].map((s) => ({
      ...s,
      category: s.category === 'teatro' ? null : s.category,
    }));
  },
};

// ---- Per-theater adapters --------------------------------------------------
// Each adapter is keyed by Theater.adapter and maps a site's repertoire to
// ScrapedShow[]. They reuse the generic extractJsonLdEvents() where a site has
// schema.org markup (see gamScraper), or parse bespoke HTML (see municipal).

// ---- Teatro Municipal de Santiago (live reference adapter) -----------------
// municipal.cl is WordPress; the repertoire lives in the custom `shows` post
// type, exposed read-only at /wp-json/wp/v2/shows. One API call (no per-show
// page fetches): title / venue / category / image come straight from the REST
// item, and the function date is parsed from the Spanish text in content.

const MONTHS_ES: Record<string, number> = {
  enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5,
  julio: 6, agosto: 7, septiembre: 8, setiembre: 8, octubre: 9, noviembre: 10, diciembre: 11,
};

// Repertoire dates scraped from theater sites are Santiago wall-clock times.
// `new Date(y, mo, d, ...)` would interpret them in the *host* timezone (UTC on
// Vercel), shifting every showtime by Chile's offset. santiagoTime() pins the
// components to America/Santiago and returns the matching UTC instant; the zone
// offset is read via Intl, so CLT (−04) / CLST (−03) DST is handled with no
// hardcoded value.
const SANTIAGO_TZ = 'America/Santiago';

function santiagoOffsetMs(utcMs: number): number {
  // (Santiago wall-clock reading of this instant) − (its UTC reading) = offset.
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: SANTIAGO_TZ,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const f = (type: string) => {
    const p = parts.find((x) => x.type === type);
    return p ? parseInt(p.value, 10) : 0;
  };
  return Date.UTC(f('year'), f('month') - 1, f('day'), f('hour'), f('minute'), f('second')) - utcMs;
}

function santiagoTime(year: number, month: number, day: number, hh = 0, mm = 0): Date {
  // Treat the components as UTC, then subtract Santiago's offset at that instant
  // to land on the UTC instant whose Santiago wall clock matches the input.
  const asUtc = Date.UTC(year, month, day, hh, mm);
  return new Date(asUtc - santiagoOffsetMs(asUtc));
}

// schema.org dates are ISO 8601, but theater feeds often omit the timezone
// (e.g. GAM emits "2026-10-02T19:30:00"). A string carrying an offset (Z or
// ±hh:mm) is an absolute instant; an offset-less one is the venue's Santiago
// wall-clock time, so anchor it there rather than let `new Date()` read it in
// the host timezone.
function isoToInstant(value: string): Date | null {
  const s = value.trim();
  if (/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(s)) {
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) {
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }
  return santiagoTime(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;|&#0?38;/g, '&')
    .replace(/&#8211;/g, '–')
    .replace(/&#8212;/g, '—')
    .replace(/&#8220;|&#8221;|&quot;/g, '"')
    .replace(/&#8217;|&#8216;|&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&aacute;/g, 'á').replace(/&eacute;/g, 'é').replace(/&iacute;/g, 'í')
    .replace(/&oacute;/g, 'ó').replace(/&uacute;/g, 'ú').replace(/&ntilde;/g, 'ñ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

// Earliest upcoming "DD de MMMM [de YYYY]" date in the text. Year is inferred
// when omitted; an evening (19:00) function time is assumed.
function parseNextSpanishDate(text: string): Date | null {
  // Handles single dates and ranges ("del 6 al 9 de julio") — takes the first day.
  const re =
    /(?:del\s+)?(\d{1,2})(?:\s+al\s+\d{1,2})?\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?:\s+(?:de\s+)?(\d{4}))?/gi;
  const now = Date.now();
  const grace = 12 * 60 * 60 * 1000;
  let best: number | null = null;
  for (const m of text.matchAll(re)) {
    const day = parseInt(m[1], 10);
    const month = MONTHS_ES[m[2].toLowerCase()];
    if (month == null) continue;
    const year = m[3] ? parseInt(m[3], 10) : new Date().getFullYear();
    let t = santiagoTime(year, month, day, 19, 0).getTime();
    if (!m[3] && t < now - 30 * 864e5) t = santiagoTime(year + 1, month, day, 19, 0).getTime();
    if (isNaN(t)) continue;
    if (t >= now - grace && (best == null || t < best)) best = t;
  }
  return best == null ? null : new Date(best);
}

// Image source, most-reliable first: Yoast og:image (always populated on this
// WP+Yoast site), then the featured media, then a content <img> (content images
// are lazy-loaded, so accept data-src / data-lazy-src too).
function pickImage(item: any, contentHtml: string): string | null {
  const og = item?.yoast_head_json?.og_image?.[0]?.url;
  if (typeof og === 'string' && og) return og;
  const feat = item?._embedded?.['wp:featuredmedia']?.[0]?.source_url;
  if (typeof feat === 'string' && feat) return feat;
  const m = contentHtml.match(/<img[^>]+(?:data-lazy-src|data-src|src)=["']([^"']+)["']/i);
  return m && !/^data:image|placeholder|blank\.gif/i.test(m[1]) ? m[1] : null;
}

function termName(item: any, taxonomy: string): string | null {
  const groups: any[] = item?._embedded?.['wp:term'] ?? [];
  for (const g of groups) for (const t of g) if (t.taxonomy === taxonomy) return t.name as string;
  return null;
}

// The `shows` CPT also holds non-performances (digital content, guided tours,
// summer courses, costume sales). Filter those out by category and title.
const MUNICIPAL_EXCLUDED_CATEGORIES = new Set(['Cartelera digital', 'Visitas guiadas temáticas']);
const MUNICIPAL_EXCLUDED_TITLE = /venta de vestuario|curso\b|visita guiada|visita tem[aá]tica|c[aá]psula/i;

function isMunicipalPerformance(category: string | null, title: string): boolean {
  if (category && MUNICIPAL_EXCLUDED_CATEGORIES.has(category)) return false;
  return !MUNICIPAL_EXCLUDED_TITLE.test(title);
}

// Image + headline date aren't in the REST list; each show page carries them as
// og:image and og:description / <title>. One fetch gets both (low-noise vs.
// scanning the whole page body, which is full of other shows' dates).
// Teatro Municipal show pages have a "FECHAS" section whose first dated line is
// the real function ("Domingo 9 de agosto – 19:00 horas"). Presale dates
// ("Inicio de preventa…") sit under PREVENTA, so we scope to the FECHAS block
// (stopping at the next section) and take the earliest upcoming date there.
function parseMunicipalDate(html: string): Date | null {
  const idx = html.search(/FECHAS/i);
  let block: string;
  if (idx >= 0) {
    block = html.slice(idx, idx + 1500);
    const stop = block.slice(6).search(/PREVENTA|PROGRAMA|ELENCO|PRECIOS|DURACI[ÓO]N|ENTRADAS|ABONO/i);
    if (stop >= 0) block = block.slice(0, stop + 6);
  } else {
    block = stripTags(html).slice(0, 12000); // no FECHAS block — best-effort
  }
  const text = stripTags(block);
  const re =
    /(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?:\s+de\s+(\d{4}))?(?:\s*[–-]\s*(\d{1,2}):(\d{2}))?/gi;
  const now = Date.now();
  let best: number | null = null;
  for (const m of text.matchAll(re)) {
    const day = parseInt(m[1], 10);
    const month = MONTHS_ES[m[2].toLowerCase()];
    if (month == null) continue;
    const year = m[3] ? parseInt(m[3], 10) : new Date().getFullYear();
    const hh = m[4] ? parseInt(m[4], 10) : 19;
    const mm = m[5] ? parseInt(m[5], 10) : 0;
    let t = santiagoTime(year, month, day, hh, mm).getTime();
    if (!m[3] && t < now - 30 * 864e5) t = santiagoTime(year + 1, month, day, hh, mm).getTime();
    if (isNaN(t)) continue;
    if (t >= now - 12 * 36e5 && (best == null || t < best)) best = t;
  }
  return best == null ? null : new Date(best);
}

async function fetchShowPageMeta(url: string): Promise<{ imageUrl: string | null; startsAt: Date | null }> {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': 'AfishaBot/1.0 (+https://expresscarwash.cl)' },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { imageUrl: null, startsAt: null };
    const html = await res.text();
    const ogImg =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1] ??
      null;
    // og:image is usually absent; fall back to the first uploaded content image
    // (the show poster), skipping logos/icons by requiring an uploads path.
    const contentImg =
      html.match(
        /<img[^>]+src=["'](https?:\/\/[^"']*\/(?:wp-content|uploads|cms)\/[^"']+\.(?:jpe?g|png|webp)[^"']*)["']/i
      )?.[1] ?? null;
    return { imageUrl: ogImg ?? contentImg, startsAt: parseMunicipalDate(html) };
  } catch {
    return { imageUrl: null, startsAt: null };
  }
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

export const municipalScraper: TheaterScraper = {
  key: 'municipal',
  async fetchShows(theater) {
    const base = theater.website.replace(/\/+$/, '');
    const url = `${base}/wp-json/wp/v2/shows?per_page=60&_embed`;
    const res = await fetch(url, {
      headers: { 'user-agent': 'AfishaBot/1.0 (+https://expresscarwash.cl)' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
    const items: any[] = await res.json();

    const shows: ScrapedShow[] = [];
    for (const it of items) {
      const link: string | undefined = it?.link;
      const title = decodeEntities(it?.title?.rendered ?? '');
      if (!link || !title) continue;
      const category = termName(it, 'category_show');
      if (!isMunicipalPerformance(category, title)) continue;
      const contentHtml: string = it?.content?.rendered ?? '';
      const excerptHtml: string = it?.excerpt?.rendered ?? '';
      shows.push({
        externalId: link,
        title,
        description: decodeEntities(excerptHtml).slice(0, 600) || null,
        // Prefer the excerpt's headline date, then fall back to content.
        startsAt:
          parseNextSpanishDate(stripTags(excerptHtml)) ??
          parseNextSpanishDate(stripTags(contentHtml)),
        venue: termName(it, 'sala_show'),
        category: category ?? 'teatro',
        priceText: null,
        priceCents: null,
        currency: 'CLP',
        sourceUrl: link,
        imageUrl: pickImage(it, contentHtml),
      });
    }

    // Enrich missing image / date from each show page's meta (limited concurrency).
    await mapLimit(shows, 6, async (s) => {
      if (!s.sourceUrl) return;
      const meta = await fetchShowPageMeta(s.sourceUrl);
      if (!s.imageUrl) s.imageUrl = meta.imageUrl;
      // The FECHAS-block date is more precise than the REST text guess.
      if (meta.startsAt) s.startsAt = meta.startsAt;
    });

    return shows;
  },
};

// ---- Centro Gabriela Mistral (GAM) ----------------------------------------
// gam.cl is a Django/Wagtail site with no public API, but every show detail
// page embeds a schema.org Event in JSON-LD. There's no single cartelera page,
// so we crawl selected programming-section listings, collect detail-page URLs,
// and run the generic JSON-LD extractor on each. Archive and open-call pages are
// skipped; pages with no active/upcoming date range drop out.

const GAM_DISCIPLINES: Record<string, string> = {
  teatro: 'Teatro',
  danza: 'Danza',
  'musica-popular': 'Música',
  'musica-clasica': 'Música',
  'nueva-opera': 'Ópera',
  'stand-up-comedy': 'Stand up comedy',
  artesvisuales: 'Exposición',
  actividades: 'Actividad',
  ideasypensamiento: 'Charla',
};

// Listing detail links look like /es/que-hacer-en-gam/<discipline>/<slug>/.
// Skip the archive and open-call pages — they aren't performances.
const GAM_EXCLUDED_SLUG = /\/(?:historico|convocatoria[a-z0-9-]*)\/?$/i;

async function gamDiscoverShowUrls(discipline: string): Promise<string[]> {
  const listUrl = `https://gam.cl/es/que-hacer-en-gam/${discipline}/`;
  const res = await fetch(listUrl, {
    headers: { 'user-agent': 'AfishaBot/1.0 (+https://expresscarwash.cl)' },
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return [];
  const html = await res.text();
  const re = new RegExp(`https://gam\\.cl/es/que-hacer-en-gam/${discipline}/[a-z0-9-]+/?`, 'gi');
  const urls = new Set<string>();
  for (const m of html.matchAll(re)) {
    const u = m[0].endsWith('/') ? m[0] : `${m[0]}/`;
    if (!GAM_EXCLUDED_SLUG.test(u)) urls.add(u);
  }
  return [...urls];
}

function isCurrentOrUpcoming(show: ScrapedShow): boolean {
  const grace = 12 * 60 * 60 * 1000;
  const threshold = Date.now() - grace;
  const end = show.endsAt?.getTime();
  if (end != null && !isNaN(end)) return end >= threshold;
  const start = show.startsAt?.getTime();
  return start != null && !isNaN(start) && start >= threshold;
}

function gamPrice(html: string): { priceCents: number | null; priceText: string | null } {
  const text = htmlText(html);
  const amounts = [...text.matchAll(/\$\s*(\d{1,3}(?:\.\d{3})+|\d{4,6})(?:,\d+)?/g)]
    .map((m) => parseClpAmount(m[1]))
    .filter((n): n is number => n != null && isFinite(n) && n >= 0);

  if (amounts.length > 0) {
    const amount = Math.min(...amounts);
    return {
      priceCents: amountToMinorUnits(amount, 'CLP'),
      priceText: `${new Intl.NumberFormat('es-CL').format(Math.round(amount))} CLP`,
    };
  }

  if (/\b(gratis|gratuit[oa]|entrada\s+(?:liberada|libre))\b/i.test(text)) {
    return { priceCents: 0, priceText: '0 CLP' };
  }

  return { priceCents: null, priceText: null };
}

// Each GAM detail page carries one schema.org Event; reuse the generic
// extractor and keep only pages that yield a current/upcoming date or date
// range. The raw category is the section the show was found under; controlled
// slugs are derived from the section plus title so broad buckets like
// "Actividades" can still fill charla / evento-interactivo without noisy
// description words leaking into unrelated categories.
export const gamScraper: TheaterScraper = {
  key: 'gam',
  async fetchShows() {
    const byUrl = new Map<string, string>(); // detail URL -> discipline label
    for (const [disc, label] of Object.entries(GAM_DISCIPLINES)) {
      let urls: string[] = [];
      try {
        urls = await gamDiscoverShowUrls(disc);
      } catch {
        urls = []; // one discipline listing failing never blocks the others
      }
      for (const u of urls) if (!byUrl.has(u)) byUrl.set(u, label);
    }

    const shows: ScrapedShow[] = [];
    await mapLimit([...byUrl.keys()], 6, async (url) => {
      let html = '';
      try {
        const res = await fetch(url, {
          headers: { 'user-agent': 'AfishaBot/1.0 (+https://expresscarwash.cl; theater repertoire aggregator)' },
          cache: 'no-store',
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) return;
        html = await res.text();
      } catch {
        return; // a single broken detail page never blocks the others
      }
      const events = extractJsonLdEventsFromHtml(html, url);
      const ev = events[0];
      if (!ev || !isCurrentOrUpcoming(ev)) return;
      const price = gamPrice(html);
      const category = byUrl.get(url) ?? 'Teatro';
      ev.category = category;
      ev.categories = normalizeEventCategories(
        [category, ev.title].filter(Boolean).join(' ')
      );
      ev.priceText = ev.priceText ?? price.priceText;
      ev.priceCents = ev.priceCents ?? price.priceCents;
      ev.venue = ev.venue ? decodeEntities(ev.venue) : null;
      shows.push(ev);
    });

    return shows;
  },
};

// ---- Teatro Municipal de Las Condes ---------------------------------------
// tmlascondes.cl is WordPress, but the public REST posts have empty content and
// no event metadata. The live repertoire is rendered on /estrenos/ as cards;
// each detail page carries the useful parts: exact "Fechas y Horarios", ticket
// URL, price in a small schema.org Event block, and og:image/description.

interface LasCondesCard {
  url: string;
  title: string;
  category: string | null;
  dateText: string | null;
  imageUrl: string | null;
}

function htmlText(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  );
}

function metaContent(html: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const before = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["']`,
    'i'
  );
  const after = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i'
  );
  const value = html.match(before)?.[1] ?? html.match(after)?.[1];
  return value ? decodeEntities(value) : null;
}

function firstClassText(html: string, className: string): string | null {
  const re = new RegExp(`class=["'][^"']*${className}[^"']*["'][^>]*>([\\s\\S]*?)<\\/[^>]+>`, 'i');
  return decodeEntities(html.match(re)?.[1] ?? '') || null;
}

function parseLasCondesCards(html: string): LasCondesCard[] {
  const cards = new Map<string, LasCondesCard>();
  const articleRe = /<article\b[^>]*class=["'][^"']*\bcartelera-item\b[^"']*["'][\s\S]*?<\/article>/gi;
  for (const m of html.matchAll(articleRe)) {
    const block = m[0];
    const url = decodeEntities(block.match(/<a\s+href=["']([^"']+)/i)?.[1] ?? '');
    const title = firstClassText(block, 'titulo-evento');
    if (!url || !title) continue;
    const category =
      decodeEntities(
        block.match(/class=["'][^"']*tipo-espectaculo[^"']*["'][\s\S]*?<strong>([\s\S]*?)<\/strong>/i)?.[1] ?? ''
      ) || null;
    const dateText = firstClassText(block, 'fecha');
    const imageUrl = decodeEntities(block.match(/background-image:url\(['"]?([^'")]+)['"]?\)/i)?.[1] ?? '') || null;
    cards.set(url, { url, title, category, dateText, imageUrl });
  }
  return [...cards.values()];
}

function parseLasCondesDateText(text: string, requireTime: boolean): Date | null {
  const months = Object.keys(MONTHS_ES).join('|');
  const re = new RegExp(
    `(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)?\\s*` +
      `(\\d{1,2})(?:\\s*(?:al|a|y|[-–])\\s*\\d{1,2})?\\s+de\\s+(${months})` +
      `(?:\\s+(?:de\\s+)?(\\d{4}))?` +
      `(?:\\s*[•·,\\-–]?\\s*(\\d{1,2})(?::(\\d{2}))?\\s*(?:horas?|hrs?\\.?|h\\b))?`,
    'gi'
  );
  const now = Date.now();
  const grace = 12 * 60 * 60 * 1000;
  let best: number | null = null;
  for (const m of text.matchAll(re)) {
    if (requireTime && !m[4]) continue;
    const day = parseInt(m[1], 10);
    const month = MONTHS_ES[m[2].toLowerCase()];
    if (month == null) continue;
    const year = m[3] ? parseInt(m[3], 10) : new Date().getFullYear();
    const hh = m[4] ? parseInt(m[4], 10) : 19;
    const mm = m[5] ? parseInt(m[5], 10) : 0;
    let t = santiagoTime(year, month, day, hh, mm).getTime();
    if (!m[3] && t < now - 30 * 864e5) t = santiagoTime(year + 1, month, day, hh, mm).getTime();
    if (isNaN(t)) continue;
    if (t >= now - grace && (best == null || t < best)) best = t;
  }
  return best == null ? null : new Date(best);
}

function lasCondesJsonLdEvents(html: string): any[] {
  const events: any[] = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: any;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      continue;
    }
    const nodes = asArray(data).flatMap((d: any) => (d?.['@graph'] ? asArray(d['@graph']) : [d]));
    for (const node of nodes) {
      const types = asArray(node?.['@type']).map((t) => String(t).toLowerCase());
      if (types.some((t) => t.includes('event'))) events.push(node);
    }
  }
  return events;
}

function parseClpAmount(value: unknown): number | null {
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;
  const cleaned = raw.replace(/[^\d,.-]/g, '');
  const normalized = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(cleaned)
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned.replace(',', '.');
  const n = parseFloat(normalized);
  return isFinite(n) ? n : null;
}

function lasCondesPrice(events: any[]): { priceCents: number | null; priceText: string | null } {
  for (const ev of events) {
    const offer = asArray(ev?.offers)[0];
    const raw = offer?.price ?? offer?.lowPrice;
    const amount = parseClpAmount(raw);
    if (amount != null) {
      const currency = offer?.priceCurrency ?? 'CLP';
      return {
        priceCents: amountToMinorUnits(amount, currency),
        priceText: `${new Intl.NumberFormat('es-CL').format(Math.round(amount))} ${currency}`,
      };
    }
  }
  return { priceCents: null, priceText: null };
}

function lasCondesEventStart(events: any[]): Date | null {
  const now = Date.now();
  const grace = 12 * 60 * 60 * 1000;
  for (const ev of events) {
    if (typeof ev?.startDate !== 'string') continue;
    const d = isoToInstant(ev.startDate);
    if (d && !isNaN(d.getTime()) && d.getTime() >= now - grace) return d;
  }
  return null;
}

function lasCondesTicketUrl(html: string): string | null {
  const urls = [...html.matchAll(/href=["']([^"']*(?:sertex|puntoticket)[^"']*)["']/gi)]
    .map((m) => decodeEntities(m[1]))
    .filter(Boolean);
  return urls[0] ?? null;
}

export const lasCondesScraper: TheaterScraper = {
  key: 'lascondes',
  async fetchShows(theater) {
    const base = theater.website.replace(/\/+$/, '');
    const listUrl = `${base}/estrenos/`;
    const res = await fetch(listUrl, {
      headers: { 'user-agent': 'AfishaBot/1.0 (+https://expresscarwash.cl)' },
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${listUrl}`);

    const cards = parseLasCondesCards(await res.text());
    const shows: ScrapedShow[] = [];

    await mapLimit(cards, 6, async (card) => {
      try {
        const detailRes = await fetch(card.url, {
          headers: { 'user-agent': 'AfishaBot/1.0 (+https://expresscarwash.cl)' },
          cache: 'no-store',
          signal: AbortSignal.timeout(12000),
        });
        if (!detailRes.ok) return;
        const html = await detailRes.text();
        const events = lasCondesJsonLdEvents(html);
        const description = metaContent(html, 'og:description') ?? metaContent(html, 'description');
        const content = html.match(/<div id=["']content_principal["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>/i)?.[1] ?? html;
        const startsAt =
          parseLasCondesDateText(htmlText(content), true) ??
          parseLasCondesDateText(card.dateText ?? '', false) ??
          lasCondesEventStart(events);
        const { priceCents, priceText } = lasCondesPrice(events);
        const sourceUrl = lasCondesTicketUrl(html) ?? card.url;
        const category = card.category ?? 'teatro';

        shows.push({
          externalId: card.url,
          title: card.title,
          description: description ? description.slice(0, 600) : null,
          startsAt,
          venue: 'Teatro Municipal de Las Condes',
          category,
          categories: normalizeEventCategories([category, card.title, description].filter(Boolean).join(' ')),
          priceText,
          priceCents,
          currency: 'CLP',
          sourceUrl,
          imageUrl: card.imageUrl ?? metaContent(html, 'og:image'),
        });
      } catch {
        // A single stale card or broken detail page should not fail the theater.
      }
    });

    return shows;
  },
};

// ---- Teatro UC (Facultad de Artes UC) --------------------------------------
// teatrouc.uc.cl runs The Events Calendar (Modern Tribe), which serves a clean
// REST feed at /wp-json/tribe/events/v1/events: every event carries an absolute
// utc_start_date plus title / venue / image / cost. So this adapter is a straight
// map over the paged feed — no per-show fetches, no JSON-LD, no date guessing
// (the UTC instant is authoritative). The seed URL teatrouc.cl 301s to the
// canonical teatrouc.uc.cl where the API lives, so the host is pinned here the
// same way gam.cl is in gamScraper.

const TEATROUC_API = 'https://teatrouc.uc.cl/wp-json/tribe/events/v1/events';

// The calendar also carries workshops, talks and auditions; drop the obvious
// non-performances by title keyword.
const TEATROUC_EXCLUDED_TITLE =
  /\b(taller|curso|conversatorio|laboratorio|audici[oó]n|convocatoria|seminario|charla|mesa\s+redonda)\b/i;

// The Events Calendar emits utc_* fields as UTC wall-clock with no zone marker
// ("2026-06-04 23:00:00"); tag those with Z. start_date / end_date are the venue's
// Santiago wall clock, read as such via the shared isoToInstant.
function tecInstant(value: unknown, utc: boolean): Date | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  return isoToInstant(value.trim().replace(' ', 'T') + (utc ? 'Z' : ''));
}

function tecCost(ev: any): { priceCents: number | null; priceText: string | null } {
  const values: any[] = Array.isArray(ev?.cost_details?.values) ? ev.cost_details.values : [];
  const nums = values
    .map((v) => parseFloat(String(v).replace(/[^\d.]/g, '')))
    .filter((n) => isFinite(n));
  if (nums.length) {
    // Cheapest tier, in the currency's minor units (whole pesos for CLP).
    return { priceCents: amountToMinorUnits(Math.min(...nums), 'CLP'), priceText: ev.cost || null };
  }
  const cost = typeof ev?.cost === 'string' ? ev.cost.trim() : '';
  if (/liberad|gratis|gratuit|entrada\s+libre/i.test(cost)) return { priceCents: 0, priceText: cost };
  return { priceCents: null, priceText: cost || null };
}

export const teatroUcScraper: TheaterScraper = {
  key: 'teatrouc',
  async fetchShows() {
    const today = new Date().toISOString().slice(0, 10); // only upcoming events
    const shows: ScrapedShow[] = [];
    let page = 1;
    let totalPages = 1;
    do {
      const url = `${TEATROUC_API}?per_page=50&page=${page}&start_date=${today}`;
      let data: any;
      try {
        const res = await fetch(url, {
          headers: { 'user-agent': 'AfishaBot/1.0 (+https://expresscarwash.cl)' },
          cache: 'no-store',
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) break; // TEC 400s past the last page
        data = await res.json();
      } catch {
        break;
      }
      totalPages = Number(data?.total_pages) || 1;
      for (const ev of Array.isArray(data?.events) ? data.events : []) {
        const eventUrl = typeof ev?.url === 'string' ? ev.url : null;
        const title = decodeEntities(String(ev?.title ?? '')).trim();
        if (!eventUrl || !title || TEATROUC_EXCLUDED_TITLE.test(title)) continue;
        const venueObj = ev?.venue;
        const venue =
          venueObj && typeof venueObj === 'object' && !Array.isArray(venueObj) && typeof venueObj.venue === 'string'
            ? decodeEntities(venueObj.venue)
            : null;
        const imageObj = ev?.image;
        const imageUrl =
          imageObj && typeof imageObj === 'object' && typeof imageObj.url === 'string' ? imageObj.url : null;
        const category =
          Array.isArray(ev?.categories) && ev.categories[0]?.name ? String(ev.categories[0].name) : 'teatro';
        const { priceCents, priceText } = tecCost(ev);
        shows.push({
          externalId: eventUrl,
          title,
          description: decodeEntities(String(ev?.excerpt ?? ev?.description ?? '')).slice(0, 600) || null,
          startsAt: tecInstant(ev?.utc_start_date, true) ?? tecInstant(ev?.start_date, false),
          endsAt: tecInstant(ev?.utc_end_date, true) ?? tecInstant(ev?.end_date, false),
          venue,
          category,
          priceText,
          priceCents,
          currency: 'CLP',
          sourceUrl: eventUrl,
          imageUrl,
        });
      }
      page++;
    } while (page <= totalPages);

    return shows;
  },
};

// ---- Ticketplus (nationwide ticketing platform) -----------------------------
// ticketplus.cl renders its catalogue client-side: /taxons/* and /companies/*
// arrive as an empty shell, which is why pointing the generic JSON-LD fallback
// at them harvested nothing for as long as they were configured. Every *event*
// page, by contrast, ships a complete server-rendered schema.org Event — name,
// startDate, location, AggregateOffer — so the only thing missing was a way to
// enumerate them. The root sitemap is that way: it lists the whole catalogue.
//
// Seller subdomains (ceacuchile.ticketplus.cl and the rest) republish their
// events under the canonical ticketplus.cl/events/<slug>, so crawling the one
// sitemap covers every seller on the platform without enumerating them — and
// keeps a single row per event no matter how many storefronts sell it.

const TICKETPLUS_SITEMAP = 'https://ticketplus.cl/sitemap.xml';

// One fetch per event over a catalogue several hundred long. 8 keeps the venue
// within the orchestrator's per-source budget without hammering the host.
const TICKETPLUS_CONCURRENCY = 8;

/**
 * The event URLs listed in a Ticketplus sitemap. Exported for the unit test:
 * discovery is the half of this adapter that can be checked without a network.
 */
export function ticketplusEventUrlsFromSitemap(xml: string): string[] {
  const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
  // /events/<slug> only — the same sitemap also lists companies, states and
  // taxons, none of which carry Event markup.
  return [...new Set(locs.filter((u) => /\/events\/[^/?#]+$/.test(u)))];
}

async function ticketplusFetchSitemap(sitemapUrl: string): Promise<string> {
  const res = await fetch(sitemapUrl, {
    headers: {
      'user-agent': 'AfishaBot/1.0 (+https://expresscarwash.cl; theater repertoire aggregator)',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${sitemapUrl}`);
  return res.text();
}

/**
 * Ticketplus renders its JSON-LD through something that cannot hold non-ASCII:
 * "Concierto N°15 • Appassionato" arrives as "Concierto N?15 ? Appassionato",
 * and accents go with it. The same page's og:title carries correct UTF-8, so it
 * is the better title whenever the JSON-LD one shows that damage — about one
 * event in six. A title whose own wording contains a question mark is left
 * alone: og:title would show the same '?' and the guard below rejects it.
 *
 * Exported for the unit test.
 */
export function ticketplusTitle(jsonLdTitle: string, html: string): string {
  if (!jsonLdTitle.includes('?')) return jsonLdTitle;
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i)?.[1];
  if (!og) return jsonLdTitle;
  const clean = decodeEntities(og)
    .replace(/^\s*Entradas para\s+/i, '')
    .replace(/\s*-\s*Ticketplus\s*$/i, '')
    .trim();
  return clean && !clean.includes('?') ? clean : jsonLdTitle;
}

/** Lowercase and strip accents, so "Bío Bío" and "Bio Bio" compare equal. */
function foldText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * A venue key that survives how Ticketplus writes the same hall twice —
 * "Hilaria" and "Hilaria, Santiago", "Club Subterraneo" and "Club Subterráneo".
 * Grouping on this is what lets one venue's decided events name its undecided
 * ones.
 */
function ticketplusVenueKey(venue: string): string {
  return foldText(venue)
    .replace(/,?\s*(santiago( de chile)?|chile|region metropolitana)\s*$/, '')
    .replace(/\s*\(.*\)\s*$/, '')
    // "Distrito 04" and "Distrito 4" are one restobar.
    .replace(/\b0+(\d)/g, '$1')
    .trim();
}

// Below this a curated name is too short to match on: "GAM" or "M100" would
// collide with half the catalogue.
const TICKETPLUS_VENUE_MATCH_MIN = 6;

/**
 * The location categories our own venue catalogue holds for the halls
 * Ticketplus names, keyed by the same folded venue key.
 *
 * Ticketplus sells for everyone and types every listing as a bare `Event`, so a
 * comedy club's night and a symphony concert arrive looking identical. The
 * catalogue in prisma/sourceVenues.ts already records what each hall is, and
 * feeding that back as `venueCategories` is what lets eventCategoriesFrom reach
 * its venue-kind rules — a stand-up room programmes stand-up.
 */
async function ticketplusVenueCategories(): Promise<Map<string, string[]>> {
  const venues = await prisma.theater.findMany({
    where: { isActive: true },
    select: { name: true, categories: true },
  });
  const byKey = new Map<string, string[]>();
  for (const venue of venues) {
    if (venue.categories.length === 0) continue;
    const key = ticketplusVenueKey(venue.name);
    if (key.length >= TICKETPLUS_VENUE_MATCH_MIN && !byKey.has(key)) {
      byKey.set(key, venue.categories);
    }
  }
  return byKey;
}

/** The catalogue's categories for a scraped venue name, exact match or prefix. */
function lookupVenueCategories(
  venue: string | null,
  byKey: Map<string, string[]>
): string[] {
  if (!venue) return [];
  const key = ticketplusVenueKey(venue);
  const exact = byKey.get(key);
  if (exact) return exact;
  // "HAPPY PEOPLE PISO 2" is the upstairs room of "Happy People".
  for (const [candidate, categories] of byKey) {
    if (key.startsWith(`${candidate} `)) return categories;
  }
  return [];
}

/** Where an event's JSON-LD places it: region, commune and coordinates. */
export function ticketplusPlace(html: string): {
  region: string | null;
  locality: string | null;
  lat: number | null;
  lon: number | null;
} {
  const empty = { region: null, locality: null, lat: null, lon: null };
  for (const m of html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  )) {
    let data: any;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      continue;
    }
    for (const node of asArray(data)) {
      const types = asArray(node?.['@type']).map((t) => String(t).toLowerCase());
      if (!types.some((t) => t.includes('event'))) continue;
      const place = asArray(node.location)[0] ?? {};
      const address = place.address ?? {};
      const num = (v: unknown) => {
        const n = parseFloat(String(v));
        return isFinite(n) ? n : null;
      };
      return {
        region: typeof address.addressRegion === 'string' ? address.addressRegion : null,
        locality: typeof address.addressLocality === 'string' ? address.addressLocality : null,
        lat: num(place.geo?.latitude),
        lon: num(place.geo?.longitude),
      };
    }
  }
  return empty;
}

// Greater Santiago. Deliberately a little wider than the built-up area so the
// outlying communes of the Región Metropolitana (Melipilla, Buin, Colina) count,
// while the nearest other metropolitan areas stay out: Valparaíso and Viña sit
// west of −71.2, Rancagua south of −34.0.
const SANTIAGO_BBOX = { latMin: -34.0, latMax: -33.0, lonMin: -71.2, lonMax: -70.2 };

/**
 * Whether a Ticketplus place is in Santiago.
 *
 * Ticketplus writes the region as free text and is inconsistent about it — the
 * same region arrives as "Región del Biobío" and "Bío Bío", and a couple of
 * events carry an empty string or a truncated "Santiago de". So the region is
 * read loosely and the coordinates, which every event carries and which cannot
 * be spelled two ways, settle whatever the text leaves open.
 */
export function isInSantiago(place: {
  region: string | null;
  lat: number | null;
  lon: number | null;
}): boolean {
  const region = foldText(place.region ?? '');
  if (region && /metropolitana|santiago/.test(region)) return true;

  const { lat, lon } = place;
  if (lat == null || lon == null) return false;
  return (
    lat >= SANTIAGO_BBOX.latMin &&
    lat <= SANTIAGO_BBOX.latMax &&
    lon >= SANTIAGO_BBOX.lonMin &&
    lon <= SANTIAGO_BBOX.lonMax
  );
}

// Ticketplus files its catalogue under these ten taxons — its own answer to what
// an event is, and so the best one available. The listings are not paginated and
// only reach part of the catalogue (about 130 of 330 events), which is why they
// open a cascade rather than settle it.
const TICKETPLUS_TAXON_CATEGORIES: Record<string, string> = {
  teatros: 'obra-de-teatro',
  fiestas: 'fiesta-y-vida-nocturna',
  familiar: 'familia',
  deporte: 'deportes',
  futbol: 'deportes',
  basquetbol: 'deportes',
  rugby: 'deportes',
  'conciertos-y-espectaculos': 'concierto',
  'congresos-y-charlas': 'charla',
  festivales: 'festival',
};

/** event slug -> our category, as filed by Ticketplus itself. */
async function ticketplusTaxonMap(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  await mapLimit(Object.keys(TICKETPLUS_TAXON_CATEGORIES), 5, async (taxon) => {
    let html = '';
    try {
      const res = await fetch(`https://ticketplus.cl/taxons/${taxon}`, {
        headers: { 'user-agent': 'AfishaBot/1.0 (+https://expresscarwash.cl)' },
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return;
      html = await res.text();
    } catch {
      return; // the taxons only sharpen categories; losing one is not fatal
    }
    for (const m of html.matchAll(/href="\/events\/([^"?#]+)"/g)) {
      // First taxon to claim a slug keeps it: the specific sports taxons are
      // listed after the general one, and either maps to the same category.
      if (!map.has(m[1])) map.set(m[1], TICKETPLUS_TAXON_CATEGORIES[taxon]);
    }
  });
  return map;
}

// What a Ticketplus listing calls itself when it is a club night. The platform
// sells for venues whose whole programme is parties titled in a house idiom
// ("RUMBA Full Ultrabailable", "MARTES SE SALE! (+21)") that the general
// taxonomy has no reason to know. Kept local to this adapter so the shared
// vocabulary stays driven by what venues actually publish.
const TICKETPLUS_NIGHTLIFE =
  /\b(ultrabailable|bailable|full\s+dance|reggaeton|after\s?party|carrete|tocata|dj\s|\bdj\b|matine)\b|\(\+\s*\d{2}\s*\)/;

const TICKETPLUS_VENUE_NIGHTLIFE = /\b(club|disco|discotheque|pub|bar)\b/;

function ticketplusIdiomCategory(title: string, venue: string | null): string | null {
  const text = foldText(`${title} ${venue ?? ''}`);
  if (TICKETPLUS_NIGHTLIFE.test(text)) return 'fiesta-y-vida-nocturna';
  if (venue && TICKETPLUS_VENUE_NIGHTLIFE.test(foldText(venue))) return 'fiesta-y-vida-nocturna';
  return null;
}

// Last resort, and the one that empties the `otros` bucket: Chilean venues say
// what they are in their own name — a Sala or a Centro Cultural stages work, a
// Gimnasio hosts sport, an Expo Center holds fairs. Read in order, most specific
// first, because "Coliseo" is a theatre while "Coliseo Deportivo" is not, and
// "Club Subterráneo" was already claimed as nightlife further up the cascade.
const TICKETPLUS_VENUE_KINDS: [RegExp, string][] = [
  [/gimnasio|estadio|coliseo deportivo|cancha|hipodromo|centro deportivo/, 'deportes'],
  [/expo|feria|centro de convenciones|riesco/, 'exposicion'],
  [/museo|galeria|planetario|biblioteca/, 'exposicion'],
  [/teatro|sala|centro cultural|matucana|nave|detuch|anfiteatro|espacio|casa viva/, 'obra-de-teatro'],
  [/hotel|restaurante|vina |vinedo|bodega/, 'gastronomia'],
];

// The same question asked of the title, for listings whose venue gives nothing
// away — season tickets and club memberships name their sport, fairs their fair.
const TICKETPLUS_TITLE_KINDS: [RegExp, string][] = [
  [
    /\babonos?\b|socio abonado|atletico|basquet|basket|futbol|rugby|\bcopa\b|torneo|deportivo|\bcorrida\b|maraton|running|trail/,
    'deportes',
  ],
  [/\bexpo|feria|congreso|summit|\bprint/, 'exposicion'],
  [/devops|hackathon|\bdev\b|\bit\b|software|digital|\btech/, 'tecnologia'],
  // A fonda is the Fiestas Patrias fair — days of food, cueca and stalls.
  [/\bfonda\b|fiestas patrias|dieciocher/, 'festival'],
  [/\bball\b|\bkiki\b|vogue/, 'fiesta-y-vida-nocturna'],
  [/\btango\b|\bcancion\b|\bcanto\b|folclor|cueca|\bcoro\b|orquesta/, 'concierto'],
  [/degustacion|\bcata\b|gastronom|\bwine\b|cerveza|\bbistro\b/, 'gastronomia'],
];

function ticketplusVenueKindCategory(title: string, venue: string | null): string | null {
  const venueText = foldText(venue ?? '');
  for (const [pattern, category] of TICKETPLUS_VENUE_KINDS) {
    if (pattern.test(venueText)) return category;
  }
  const titleText = foldText(title);
  for (const [pattern, category] of TICKETPLUS_TITLE_KINDS) {
    if (pattern.test(titleText)) return category;
  }
  return null;
}

/**
 * Events the cascade could not name are given the category their own venue
 * mostly programmes — a hall whose other fifteen listings are all plays is
 * putting on a play. This reads the answer off the batch in hand rather than
 * guessing, so it only fires where the venue has already been decided elsewhere.
 * Whatever is still unnamed afterwards falls to the venue-kind reading above.
 */
function ticketplusFillFromVenue(shows: ScrapedShow[]): ScrapedShow[] {
  const byVenue = new Map<string, Map<string, number>>();
  for (const s of shows) {
    const category = s.categories?.[0];
    if (!s.venue || !category || category === 'otros') continue;
    const key = ticketplusVenueKey(s.venue);
    const tally = byVenue.get(key) ?? new Map<string, number>();
    tally.set(category, (tally.get(category) ?? 0) + 1);
    byVenue.set(key, tally);
  }

  for (const s of shows) {
    if (s.categories?.length) continue;
    const tally = s.venue ? byVenue.get(ticketplusVenueKey(s.venue)) : undefined;
    const [best] = tally ? [...tally.entries()].sort((a, b) => b[1] - a[1]) : [];
    const category = best?.[0] ?? ticketplusVenueKindCategory(s.title, s.venue ?? null);
    if (category) s.categories = [category];
  }

  return shows;
}

export const ticketplusScraper: TheaterScraper = {
  key: 'ticketplus',
  async fetchShows(theater) {
    // The sitemap is the source of truth; a configured eventSource may point at
    // a different one (a seller subdomain publishes its own), so honour that.
    const sitemapUrl =
      (theater.eventSources ?? []).find((u) => /sitemap[^/]*\.xml$/i.test(u)) ?? TICKETPLUS_SITEMAP;

    // Unlike a single dead event page, a sitemap that will not load leaves us
    // with nothing to crawl — that is a failure, not an empty catalogue, so it
    // is left to propagate.
    const urls = ticketplusEventUrlsFromSitemap(await ticketplusFetchSitemap(sitemapUrl));
    const taxonCategories = await ticketplusTaxonMap();
    const venueCategoriesByKey = await ticketplusVenueCategories();

    const shows: ScrapedShow[] = [];
    await mapLimit(urls, TICKETPLUS_CONCURRENCY, async (url) => {
      // The page is read rather than handed to extractJsonLdEvents so the
      // og:title repair above has the surrounding markup to work with.
      let html = '';
      try {
        const res = await fetch(url, {
          headers: {
            'user-agent': 'AfishaBot/1.0 (+https://expresscarwash.cl; theater repertoire aggregator)',
          },
          cache: 'no-store',
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) return;
        html = await res.text();
      } catch {
        return; // one withdrawn/broken event page never blocks the catalogue
      }

      const ev = extractJsonLdEventsFromHtml(html, url)[0];
      // The sitemap keeps selling-finished events around; only what is still to
      // come belongs on the site.
      if (!ev || !isCurrentOrUpcoming(ev)) return;

      // Ticketplus sells for the whole country; this site covers Santiago.
      if (!isInSantiago(ticketplusPlace(html))) return;

      // nodeToShow defaults the raw category to 'teatro'. Ticketplus sells for
      // every kind of venue, so that guess would be wrong far more often than
      // right — it is cleared, and the category worked out below instead.
      ev.category = null;
      ev.title = ticketplusTitle(decodeEntities(ev.title), html);
      ev.venue = ev.venue ? decodeEntities(ev.venue) : null;

      // The cascade, strongest signal first. What the listing calls itself leads:
      // a taxon page carries a carousel of featured events alongside its own, so
      // "Concierto N°15" turns up under /taxons/teatros and the platform's filing
      // cannot outrank the word "Concierto" in the title. The taxon still answers
      // for the many listings whose wording says nothing either way.
      const slug = url.split('/events/')[1] ?? '';
      const category =
        eventCategoriesFrom({
          title: ev.title,
          description: ev.description,
          venue: ev.venue,
          schemaTypes: ev.schemaTypes ?? undefined,
          venueCategories: lookupVenueCategories(ev.venue, venueCategoriesByKey),
          sourceSlug: 'ticketplus-chile',
        }).find((c) => c !== 'otros') ??
        taxonCategories.get(slug) ??
        ticketplusIdiomCategory(ev.title, ev.venue);

      ev.categories = category ? [category] : null;
      shows.push(ev);
    });

    return ticketplusFillFromVenue(shows);
  },
};

export const SCRAPERS: Record<string, TheaterScraper> = {
  municipal: municipalScraper,
  gam: gamScraper,
  lascondes: lasCondesScraper,
  teatrouc: teatroUcScraper,
  ticketplus: ticketplusScraper,
  jsonld: genericJsonLdScraper,
};

// ---- Orchestrator ----------------------------------------------------------

export interface ScrapeResult {
  theater: string;
  ok: boolean;
  found: number;
  upserted: number;
  /** Entries dropped because the source gave no direct link to the event. */
  skippedLinkless: number;
  /** How each price fared against the source's own wording before it was written. */
  prices: PriceAuditTally;
  /** One line per corrected or dropped price, for the scrape report. */
  priceIssues: string[];
  error?: string;
}

/**
 * The link to the event's own page on the source. Everything the site shows —
 * dates, prices, booking — lives there, and a listing we cannot open is not
 * worth storing, so entries pointing nowhere (or merely at the venue's
 * homepage) are dropped at scrape time.
 */
export function directEventUrl(show: Pick<ScrapedShow, 'sourceUrl'>): string | null {
  return hasDirectLink(show) ? show.sourceUrl!.trim() : null;
}

/**
 * Runs every active theater, upserting its shows. Venues without a bespoke
 * adapter fall back to the generic JSON-LD extractor, so all sources are
 * attempted. Each theater is isolated: a failure is recorded on the Theater
 * row and never aborts the others. Idempotent — re-running updates
 * `lastSeenAt` and details. Venues run in small parallel batches so ~200
 * sources finish in minutes instead of hours.
 */
const SCRAPE_CONCURRENCY = 8;

export async function runScrape(): Promise<ScrapeResult[]> {
  const theaters = await prisma.theater.findMany({
    where: { isActive: true },
  });

  const results: ScrapeResult[] = [];

  for (let i = 0; i < theaters.length; i += SCRAPE_CONCURRENCY) {
    const batch = theaters.slice(i, i + SCRAPE_CONCURRENCY);
    const batchResults = await Promise.all(batch.map((theater) => scrapeOne(theater)));
    results.push(...batchResults);
  }

  return results;
}

/**
 * The categories a scraped listing is stored with.
 *
 * An adapter that worked out something specific is believed; `otros` is not an
 * answer, it is the absence of one, so it is re-derived here — where the source
 * venue is in hand — from the listing's label, title, description and
 * schema.org type, then from what the venue itself programmes.
 */
function scrapedShowCategories(
  show: ScrapedShow,
  theater: { slug: string; categories: string[] }
): string[] {
  const chosen = (show.categories ?? []).filter((category) => category !== 'otros');
  if (chosen.length > 0) return chosen;

  return eventCategoriesFrom({
    title: show.title,
    category: show.category,
    description: show.description,
    venue: show.venue,
    schemaTypes: show.schemaTypes ?? undefined,
    venueCategories: theater.categories,
    sourceSlug: theater.slug,
  });
}

async function scrapeOne(
  theater: Awaited<ReturnType<typeof prisma.theater.findMany>>[number]
): Promise<ScrapeResult> {
  const scraper = (theater.adapter && SCRAPERS[theater.adapter]) || genericJsonLdScraper;
  const now = new Date();

  {
    try {
      const shows = await scraper.fetchShows(theater);
      let upserted = 0;
      let skippedLinkless = 0;
      const prices = emptyPriceAuditTally();
      const priceIssues: string[] = [];
      for (const s of shows) {
        const sourceUrl = directEventUrl(s);
        if (!sourceUrl) {
          skippedLinkless++;
          continue;
        }
        // Nothing reaches a Show row without its price being checked against
        // the wording the source printed. See lib/scrapers/priceAudit.ts.
        const price = auditScrapedPrice(s);
        prices[price.verdict]++;
        if (price.reason) priceIssues.push(`${s.title}: ${price.reason}`);
        await prisma.show.upsert({
          where: { theaterId_externalId: { theaterId: theater.id, externalId: s.externalId } },
          create: {
            theaterId: theater.id,
            externalId: s.externalId,
            title: s.title,
            description: s.description ?? null,
            startsAt: s.startsAt ?? null,
            endsAt: s.endsAt ?? null,
            venue: s.venue ?? null,
            category: s.category ?? 'teatro',
            categories: scrapedShowCategories(s, theater),
            priceText: price.priceText,
            priceCents: price.priceCents,
            currency: s.currency ?? 'CLP',
            sourceUrl,
            imageUrl: s.imageUrl ?? null,
            firstSeenAt: now,
            lastSeenAt: now,
            isActive: true,
          },
          update: {
            title: s.title,
            description: s.description ?? null,
            startsAt: s.startsAt ?? null,
            endsAt: s.endsAt ?? null,
            venue: s.venue ?? null,
            categories: scrapedShowCategories(s, theater),
            priceText: price.priceText,
            priceCents: price.priceCents,
            currency: s.currency ?? 'CLP',
            sourceUrl,
            imageUrl: s.imageUrl ?? null,
            lastSeenAt: now,
            isActive: true,
          },
        });
        upserted++;
      }
      await prisma.theater.update({
        where: { id: theater.id },
        data: { lastScrapedAt: now, lastScrapeOk: true, lastError: null },
      });
      return {
        theater: theater.slug,
        ok: true,
        found: shows.length,
        upserted,
        skippedLinkless,
        prices,
        priceIssues,
      };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      await prisma.theater.update({
        where: { id: theater.id },
        data: { lastScrapedAt: now, lastScrapeOk: false, lastError: error.slice(0, 500) },
      });
      return {
        theater: theater.slug,
        ok: false,
        found: 0,
        upserted: 0,
        skippedLinkless: 0,
        prices: emptyPriceAuditTally(),
        priceIssues: [],
        error,
      };
    }
  }
}
