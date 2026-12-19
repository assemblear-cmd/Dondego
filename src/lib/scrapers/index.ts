import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { filmKey } from '@/lib/film';
import { hasDirectLink } from '@/lib/data/showQuery';
import { scrapedCoverImage } from '@/lib/cover-image';
import { amountToMinorUnits } from '@/lib/money';
import { canonicalExternalId, planExternalIdMigration } from '@/lib/scrapers/externalId';
import {
  MONTHS_ES,
  isSantiagoMidnight,
  isoToInstant,
  santiagoTime,
  withSantiagoTime,
} from '@/lib/scrapers/dates';
import {
  asArray,
  decodeEntities,
  htmlText,
  metaContent,
  parseClpAmount,
  stripTags,
} from '@/lib/scrapers/html';
import { fetchJson, fetchText, mapLimit, probeStatus } from '@/lib/scrapers/http';
import {
  extractJsonLdEvents,
  extractJsonLdEventsFromHtml,
} from '@/lib/scrapers/jsonld';
import {
  auditScrapedPrice,
  emptyPriceAuditTally,
  type PriceAuditTally,
} from '@/lib/scrapers/priceAudit';
import {
  MAX_RETIREMENT_PROBES,
  canRetireShows,
  isGoneStatus,
  staleShowCutoff,
  supersededShowIds,
  vanishedShowWhere,
  type ShowOccurrence,
} from '@/lib/scrapers/staleShows';
import { cclmScraper } from '@/lib/scrapers/cclm';
import {
  biografoScraper,
  nemesioScraper,
  normandieScraper,
  salaKScraper,
} from '@/lib/scrapers/cineArte';
import { cinemarkScraper } from '@/lib/scrapers/cinemark';
import { vamosAlCineScraper } from '@/lib/scrapers/vamosAlCine';
import { culturalLasCondesScraper } from '@/lib/scrapers/culturalLasCondes';
import { eventbriteScraper } from '@/lib/scrapers/eventbrite';
import { feverScraper } from '@/lib/scrapers/fever';
import { icalScraper } from '@/lib/scrapers/ical';
import { meetupScraper } from '@/lib/scrapers/meetup';
import { puntoTicketScraper } from '@/lib/scrapers/puntoticket';
import { ticketmasterScraper } from '@/lib/scrapers/ticketmaster';
import type { ScrapedShow, TheaterScraper } from '@/lib/scrapers/types';
import { eventCategoriesFrom, normalizeEventCategories } from '@/lib/taxonomy';

export type { ScrapedShow, TheaterScraper } from '@/lib/scrapers/types';

// ---- Generic JSON-LD Event extractor --------------------------------------
// Lives in scrapers/jsonld.ts so bespoke adapters can reuse it without
// importing this module back; re-exported here because `@/lib/scrapers` is the
// entry point the admin scan route and the unit tests already read it from.
export {
  extractJsonLdEvents,
  extractJsonLdEventsFromHtml,
  jsonLdNodes,
  nodeToShow,
} from '@/lib/scrapers/jsonld';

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

// The headings municipal.cl files its ticket prices under, and the ones that
// begin the next section. A show page prints either a full ladder ("Precios
// Gold $80.000 … Precio 8 $ 5.500"), a single "Precio general $14.000", or a
// "Valor"/"Precio" of "Gratuito".
const MUNICIPAL_PRICE_HEADING = /\b(?:precios?|valor(?:es)?)\b/gi;
const MUNICIPAL_PRICE_BLOCK_END =
  /\b(?:edad\s+recomendada|duraci[óo]n|fechas|elenco|programa|patrocinador|auspiciador|abonos?|preventa|compra\s+tus\s+entradas)\b|#\w/i;
// Deliberately narrower than money.ts's sourcePriceIsFree, which also reads a
// bare "0" as free — inside a price block "De 0 a 6 años" would qualify.
const MUNICIPAL_FREE = /\b(?:gratuit[oa]s?|gratis|liberad[oa]s?|sin\s+costo|entrada\s+libre)\b/i;

/**
 * Drops the second half of every "$9.000 / $7.200" pair.
 *
 * The bigger recitals print two columns — "PRECIO / BANCO DE CHILE" — where the
 * right-hand figure needs a particular bank's card. Taking the block's lowest
 * number would headline Trifonov at $7.200 when anyone without that card pays
 * $9.000, which is the same lie as a wrong price. The general column is always
 * the left one.
 */
function withoutCardholderPrices(block: string): string {
  return block.replace(/(\$\s*[\d.]+)\s*\/\s*\$\s*[\d.]+/g, '$1');
}

/**
 * The cheapest ticket a Teatro Municipal show page offers, as the page prints
 * it. Until this existed the adapter stored no price at all, so all 53 of the
 * venue's listings reached the site blank while every one of their pages
 * published a price.
 *
 * Read from the page body, never from the head: Yoast copies the same ladder
 * into og:description but truncates it mid-list ("…Precio 3 $" on Cascanueces),
 * and a truncated ladder yields a cheapest price that is nothing of the sort.
 *
 * Each heading is tried in turn and the first block that actually carries a
 * price wins, so a stray "precio" elsewhere in the copy costs nothing. Free
 * wording only counts inside such a block — the site's own navigation carries
 * "Actividades gratuitas" on every page, and read page-wide that one link would
 * declare the entire repertoire free.
 *
 * Exported for the unit test.
 */
export function parseMunicipalPrice(html: string): {
  priceCents: number | null;
  priceText: string | null;
} {
  const bodyStart = html.search(/<body[\s>]/i);
  const text = htmlText(bodyStart >= 0 ? html.slice(bodyStart) : html);

  for (const heading of text.matchAll(MUNICIPAL_PRICE_HEADING)) {
    let block = text.slice(heading.index, heading.index + 900);
    // Skip the heading itself before looking for the next section, or "Precios"
    // would end the block it opens.
    const head = heading[0].length;
    const stop = block.slice(head).search(MUNICIPAL_PRICE_BLOCK_END);
    if (stop >= 0) block = block.slice(0, stop + head);

    const amounts = [...withoutCardholderPrices(block).matchAll(
      /\$\s*(\d{1,3}(?:\.\d{3})+|\d{4,6})(?:,\d+)?/g
    )]
      .map((m) => parseClpAmount(m[1]))
      .filter((n): n is number => n != null && isFinite(n) && n > 0);

    if (amounts.length > 0) {
      const amount = Math.min(...amounts);
      return {
        priceCents: amountToMinorUnits(amount, 'CLP'),
        priceText: `${new Intl.NumberFormat('es-CL').format(Math.round(amount))} CLP`,
      };
    }
    if (MUNICIPAL_FREE.test(block)) return { priceCents: 0, priceText: '0 CLP' };
  }

  return { priceCents: null, priceText: null };
}

async function fetchShowPageMeta(url: string): Promise<{
  imageUrl: string | null;
  startsAt: Date | null;
  priceCents: number | null;
  priceText: string | null;
}> {
  try {
    const html = await fetchText(url, { timeoutMs: 8000 });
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
    return {
      imageUrl: ogImg ?? contentImg,
      startsAt: parseMunicipalDate(html),
      ...parseMunicipalPrice(html),
    };
  } catch {
    return { imageUrl: null, startsAt: null, priceCents: null, priceText: null };
  }
}

export const municipalScraper: TheaterScraper = {
  key: 'municipal',
  async fetchShows(theater) {
    const base = theater.website.replace(/\/+$/, '');
    const url = `${base}/wp-json/wp/v2/shows?per_page=60&_embed`;
    const items = await fetchJson<any[]>(url);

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
      // The show page is the only place this site publishes a price; the REST
      // item carries none. Assigned together so the number and the wording the
      // price gate checks it against always come from the same reading.
      if (meta.priceCents != null) {
        s.priceCents = meta.priceCents;
        s.priceText = meta.priceText;
      }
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
  const html = await fetchText(listUrl, { timeoutMs: 10000 });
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

// GAM prints one tariff per line, the amount first and what it buys after it:
//
//   $15.000 Gral.
//   $10.500 Personas mayores, estudiantes, personas cuidadoras y personas con discapacidad.
//   $9.750 Gral. cada jueves
//
// so the rest of the line is the label.
const GAM_TARIFF = /\$\s*(\d{1,3}(?:\.\d{3})+|\d{4,6})(?:,\d+)?[^\S\n]*([^\n]*)/g;

/**
 * "Gral." and nothing after it — the fare anyone can walk up and pay.
 *
 * Every other label on that block is conditional: a concession ("Personas
 * mayores, estudiantes…"), a weekday ("Gral. cada jueves"), a presale
 * ("Preventa Gral."), or a seat class ("VIP (mejores ubicaciones)",
 * "Vista parcial").
 */
const GAM_GENERAL_TARIFF = /^gral\.?$/i;

/**
 * The cheapest GAM ticket a reader can buy without qualifying for something.
 *
 * Taking the block's lowest number headlined Sirenas at $10.500 — the
 * concession fare, against $15.000 general — and Tres Marías y una Rosa at
 * $9.750, which is the general price *on Thursdays* while every other
 * performance costs $15.000. Both are the same lie as a wrong price: the reader
 * budgets for one number and the box office asks for another.
 *
 * A condition we cannot check on the reader's behalf is one we must not quote,
 * so only an unqualified "Gral." counts. Several of those on one page means
 * several runs (a festival week and the venue's own), and the cheapest of them
 * is an honest "from". A page that labels nothing — a single flat charge —
 * keeps the lowest-of reading, which is all there is to go on.
 *
 * Exported for the unit test: which of a page's tariffs is the public one is
 * the whole of this adapter that can be checked without a network.
 */
export function gamPrice(html: string): { priceCents: number | null; priceText: string | null } {
  const text = htmlText(html);
  const tariffs = [...text.matchAll(GAM_TARIFF)]
    .map((m) => ({ amount: parseClpAmount(m[1]), label: m[2].trim() }))
    .filter((t): t is { amount: number; label: string } =>
      t.amount != null && isFinite(t.amount) && t.amount >= 0
    );

  const general = tariffs.filter((t) => GAM_GENERAL_TARIFF.test(t.label));
  const amounts = (general.length > 0 ? general : tariffs).map((t) => t.amount);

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
        html = await fetchText(url, { timeoutMs: 10000 });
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
    const cards = parseLasCondesCards(await fetchText(listUrl, { timeoutMs: 12000 }));
    const shows: ScrapedShow[] = [];

    await mapLimit(cards, 6, async (card) => {
      try {
        const html = await fetchText(card.url, { timeoutMs: 12000 });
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
        data = await fetchJson<any>(url);
      } catch {
        break; // TEC 400s past the last page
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

/**
 * The showtime a Ticketplus page prints, for the many listings whose JSON-LD
 * gives only a bare date ("startDate": "2026-08-21"). Left as it arrives, that
 * date renders as a showtime of 00:00 — about a quarter of the catalogue
 * claiming to start at midnight.
 *
 * The page's own meta description carries the hour the buyer sees
 * ("Viernes 21 AGO - 19:30 hrs"); the marked-up description block is read as a
 * second chance ("... de 2026 / 19:30 horas."). Both are the seller's wording,
 * so a match is the source speaking rather than a guess.
 *
 * Exported for the unit test.
 */
export function ticketplusStartTime(html: string): { hour: number; minute: number } | null {
  const sources = [
    metaContent(html, 'og:description'),
    metaContent(html, 'description'),
    ticketplusDescription(html),
  ];
  for (const text of sources) {
    if (!text) continue;
    // "19:30 hrs", "19:30 horas", "19.30 hrs" — the unit is required, so a
    // price ("$5.500") or a programme number can never be read as a time.
    const m = text.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*(?:hrs?\b|horas?\b|h\b)/i);
    if (m) return { hour: parseInt(m[1], 10), minute: parseInt(m[2], 10) };
  }
  return null;
}

/**
 * The event description as the page marks it up. Ticketplus's JSON-LD
 * `description` is the same text with every tag dropped and no separator put
 * back — "...Universidad de ChileGran Sala Sinfónica NacionalAv. Vicuña
 * Mackenna 20..." — which is unreadable wherever we show it. The block on the
 * page still has its paragraphs, so it is read from there.
 *
 * Exported for the unit test.
 */
export function ticketplusDescription(html: string): string | null {
  const block = html.match(
    /<div[^>]+class=["'][^"']*description-content[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
  )?.[1];
  if (!block) return null;
  const text = htmlText(block).trim();
  return text || null;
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

/**
 * Venues that sell through Ticketplus and are also scraped from their own
 * site. Sala Nemesio's film pages carry each day's sessions (see
 * scrapers/cineArte.ts); Ticketplus carries one row per film with no hour, plus
 * the cinema's annual membership, which is not an event at all.
 */
const TICKETPLUS_VENUES_WITH_OWN_SOURCE = /\bsala\s+nemesio\b/i;

export function ticketplusVenueHasOwnSource(venue: string | null | undefined): boolean {
  return !!venue && TICKETPLUS_VENUES_WITH_OWN_SOURCE.test(venue);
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

      // A venue this site reads directly is left to its own adapter, which
      // knows every session; the ticketera lists the same film once, as an
      // hourless run, and the two would sit side by side.
      if (ticketplusVenueHasOwnSource(ev.venue)) return;

      // Most listings publish "startDate": "2026-08-21" with no clock time,
      // which lands on midnight; the page prints the real one. A start already
      // carrying a time is the source's own and is left alone.
      const startTime =
        ev.startsAt && isSantiagoMidnight(ev.startsAt) ? ticketplusStartTime(html) : null;
      if (ev.startsAt && startTime) {
        ev.startsAt = withSantiagoTime(ev.startsAt, startTime.hour, startTime.minute);
        // endDate is the run's last day, written the same way. Left at midnight
        // it would close the run before that day's function has been played.
        if (ev.endsAt && isSantiagoMidnight(ev.endsAt)) {
          ev.endsAt = withSantiagoTime(ev.endsAt, startTime.hour, startTime.minute);
        }
      }

      // The JSON-LD description arrives with its paragraphs glued together;
      // the page's own block still has them.
      ev.description = ticketplusDescription(html)?.slice(0, 2000) ?? ev.description;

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
  // Ticketeras: national sellers, filtered down to Santiago. See
  // scrapers/puntoticket.ts, scrapers/ticketmaster.ts and ticketplusScraper.
  puntoticket: puntoTicketScraper,
  ticketmaster: ticketmasterScraper,
  ticketplus: ticketplusScraper,
  // Aggregators and venue sites without schema.org markup. See each file for
  // what the source publishes instead and why the generic adapter read zero.
  cclm: cclmScraper,
  culturallascondes: culturalLasCondesScraper,
  eventbrite: eventbriteScraper,
  fever: feverScraper,
  // Meetup is the exception in this block: its markup is fine, its artwork is
  // not — see the file for the per-event cover fetch.
  meetup: meetupScraper,
  // Cinemas. A multiplex is read as "a film on a day" with the timetable in
  // the description; the single-screen houses as one row per screening. See
  // scrapers/cinemark.ts and scrapers/cineArte.ts.
  cinemark: cinemarkScraper,
  // The chains that refuse to be read directly, from a public directory.
  vamosalcine: vamosAlCineScraper,
  normandie: normandieScraper,
  biografo: biografoScraper,
  nemesio: nemesioScraper,
  salak: salaKScraper,
  // Not a site but a format: any venue whose calendar plugin exposes .ics.
  ical: icalScraper,
  jsonld: genericJsonLdScraper,
};

// ---- Orchestrator ----------------------------------------------------------

export interface ScrapeResult {
  theater: string;
  ok: boolean;
  found: number;
  upserted: number;
  /** Of the upserted shows, the ones the site did not have before this run. */
  created: number;
  /** Entries dropped because the source gave no direct link to the event. */
  skippedLinkless: number;
  /**
   * Shows taken off the site because the source has stopped listing them.
   * See lib/scrapers/staleShows.ts — always 0 on a run that stored nothing.
   */
  delisted: number;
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
 * Takes off the site the shows this venue has stopped offering, and returns how
 * many. A candidate is one no scan has re-confirmed in days; it is retired only
 * if its own page then answers 404/410, so a gap in our discovery — a listing
 * we only read the first page of — can never cancel a show that is still
 * selling tickets. See lib/scrapers/staleShows.ts for why each condition is
 * there.
 */
async function retireVanishedShows(theaterId: string, runStartedAt: Date): Promise<number> {
  const candidates = await prisma.show.findMany({
    where: vanishedShowWhere(theaterId, staleShowCutoff(runStartedAt)),
    select: { id: true, sourceUrl: true },
    // Oldest first: if the cap bites, the longest-unseen are settled first and
    // the rest wait for tomorrow.
    orderBy: { lastSeenAt: 'asc' },
    take: MAX_RETIREMENT_PROBES,
  });
  if (candidates.length === 0) return 0;

  const gone: string[] = [];
  await mapLimit(candidates, 4, async (candidate) => {
    if (!candidate.sourceUrl) return;
    if (isGoneStatus(await probeStatus(candidate.sourceUrl))) gone.push(candidate.id);
  });
  if (gone.length === 0) return 0;

  const { count } = await prisma.show.updateMany({
    where: { id: { in: gone } },
    data: { isActive: false },
  });
  return count;
}

/**
 * Takes off the site the rows this run has just replaced: the same event, at
 * the same venue and hour, that the source now lists under another address.
 * The old address keeps answering 200 by redirecting, so the page check in
 * retireVanishedShows would never let it go. See lib/scrapers/staleShows.ts.
 */
async function retireSupersededShows(
  theaterId: string,
  runStartedAt: Date,
  confirmed: ShowOccurrence[]
): Promise<number> {
  if (confirmed.length === 0) return 0;
  const unconfirmed = await prisma.show.findMany({
    where: {
      theaterId,
      isActive: true,
      // The upserts stamped everything in the harvest with the run's start.
      lastSeenAt: { lt: runStartedAt },
      startsAt: { not: null },
    },
    select: { id: true, title: true, startsAt: true, venue: true },
  });
  const superseded = supersededShowIds(confirmed, unconfirmed);
  if (superseded.length === 0) return 0;

  const { count } = await prisma.show.updateMany({
    where: { id: { in: superseded } },
    data: { isActive: false },
  });
  return count;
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

export async function runScrape(
  options: {
    /**
     * Stop starting new batches once this instant has passed. A full pass takes
     * around 263 s of the cron's 300 s ceiling, so one slow upstream site is
     * enough for the platform to kill the function mid-batch — which loses the
     * whole run's report, not just the part that had not finished. Sources
     * already scraped have written their rows either way.
     */
    deadline?: Date;
  } = {}
): Promise<ScrapeResult[]> {
  const theaters = await prisma.theater.findMany({
    where: { isActive: true },
  });

  const results: ScrapeResult[] = [];
  const deadline = options.deadline?.getTime();

  for (let i = 0; i < theaters.length; i += SCRAPE_CONCURRENCY) {
    if (deadline !== undefined && Date.now() >= deadline) {
      // Never drop sources quietly: a short pass that reads as a complete one
      // is worse than a pass that says what it left out.
      console.warn(
        `runScrape: out of time after ${results.length}/${theaters.length} sources; ` +
          `${theaters.length - results.length} skipped this pass.`
      );
      break;
    }
    const batch = theaters.slice(i, i + SCRAPE_CONCURRENCY);
    const batchResults = await Promise.all(batch.map((theater) => scrapeOne(theater)));
    results.push(...batchResults);
  }

  return results;
}

/**
 * Runs one source on demand — the per-row "Scan" button on /admin/sources.
 * Same pass the daily cron makes over that venue, so it is idempotent: shows
 * the site already has are refreshed, the ones it is missing are added.
 * Returns null when no active source carries that slug.
 */
export async function scrapeSource(slug: string): Promise<ScrapeResult | null> {
  const theater = await prisma.theater.findFirst({ where: { slug, isActive: true } });
  if (!theater) return null;
  return scrapeOne(theater);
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

/**
 * Rewrites one venue's stored show ids to the form today's rule gives them,
 * merging the rows that turn out to be the same event, and returns the venue's
 * ids as they now stand. A no-op once a venue has been through it — which is
 * every venue, after its first scan on this code.
 */
async function migrateExternalIds(theaterId: string): Promise<string[]> {
  const rows = await prisma.show.findMany({
    where: { theaterId },
    select: { id: true, externalId: true, firstSeenAt: true, lastSeenAt: true },
  });
  const { renames, deleteIds } = planExternalIdMigration(rows);
  if (renames.length === 0 && deleteIds.length === 0) return rows.map((row) => row.externalId);

  // Duplicates go first: a survivor cannot take the canonical id while a
  // sibling still holds it.
  if (deleteIds.length > 0) await prisma.show.deleteMany({ where: { id: { in: deleteIds } } });
  for (const rename of renames) {
    await prisma.show.update({
      where: { id: rename.id },
      data: { externalId: rename.externalId, firstSeenAt: rename.firstSeenAt },
    });
  }

  const dropped = new Set(deleteIds);
  const renamed = new Map(renames.map((rename) => [rename.id, rename.externalId]));
  return rows
    .filter((row) => !dropped.has(row.id))
    .map((row) => renamed.get(row.id) ?? row.externalId);
}

async function scrapeOne(
  theater: Awaited<ReturnType<typeof prisma.theater.findMany>>[number]
): Promise<ScrapeResult> {
  const scraper = (theater.adapter && SCRAPERS[theater.adapter]) || genericJsonLdScraper;
  const now = new Date();

  {
    try {
      // What the site already holds for this venue, read before the upserts so
      // the run can report how many events it actually added — and, on the way
      // past, brought up to the current identity rule. See
      // lib/scrapers/externalId.ts for why the repair belongs in the scan.
      //
      // Before the fetch, not after it: a source that has stopped answering is
      // exactly the source whose stored rows nobody else will come and fix.
      // tmlascondes.cl started returning 403 to the cron on 29 August while two
      // rows per concert were still filed under its old www hrefs, and with the
      // repair sitting behind the fetch every pass since threw past it — seven
      // concerts, Gustavo Casenave among them, stayed on the calendar twice for
      // as long as the venue kept the door shut. What we hold is ours to settle
      // whether or not the venue answers today.
      const known = new Set(await migrateExternalIds(theater.id));
      const shows = await scraper.fetchShows(theater);
      let upserted = 0;
      let created = 0;
      let skippedLinkless = 0;
      const prices = emptyPriceAuditTally();
      const priceIssues: string[] = [];
      const confirmed: ShowOccurrence[] = [];
      for (const s of shows) {
        const sourceUrl = directEventUrl(s);
        if (!sourceUrl) {
          skippedLinkless++;
          continue;
        }
        // The row's identity, and the only thing standing between one event and
        // two tiles for it. Adapters hand over the href the source printed; the
        // same page printed two ways is still one show. See
        // lib/scrapers/externalId.ts.
        const externalId = canonicalExternalId(s.externalId);
        // Every adapter's cover is normalised here rather than in each parser:
        // this is the one place a scraped image becomes a stored one, and the
        // event's own page is the base a relative path has to resolve against.
        const imageUrl = scrapedCoverImage(s.imageUrl, sourceUrl);
        // Nothing reaches a Show row without its price being checked against
        // the wording the source printed. See lib/scrapers/priceAudit.ts.
        const price = auditScrapedPrice(s);
        prices[price.verdict]++;
        if (price.reason) priceIssues.push(`${s.title}: ${price.reason}`);
        const categories = scrapedShowCategories(s, theater);
        // A film is filed under the key its rows at other cinemas share, so
        // its page can answer for all of them. See lib/film.ts.
        const film = (categories[0] === 'cine' || s.screenings ? filmKey(s.title) : '') || null;
        await prisma.show.upsert({
          where: { theaterId_externalId: { theaterId: theater.id, externalId } },
          create: {
            theaterId: theater.id,
            externalId,
            title: s.title,
            description: s.description ?? null,
            startsAt: s.startsAt ?? null,
            endsAt: s.endsAt ?? null,
            venue: s.venue ?? null,
            category: s.category ?? 'teatro',
            categories,
            filmKey: film,
            screenings: s.screenings ? (s.screenings as object) : Prisma.DbNull,
            priceText: price.priceText,
            priceCents: price.priceCents,
            currency: s.currency ?? 'CLP',
            sourceUrl,
            imageUrl,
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
            categories,
            filmKey: film,
            screenings: s.screenings ? (s.screenings as object) : Prisma.DbNull,
            priceText: price.priceText,
            priceCents: price.priceCents,
            currency: s.currency ?? 'CLP',
            sourceUrl,
            imageUrl,
            lastSeenAt: now,
            isActive: true,
          },
        });
        upserted++;
        confirmed.push({ title: s.title, startsAt: s.startsAt ?? null, venue: s.venue ?? null });
        if (!known.has(externalId)) {
          known.add(externalId);
          created++;
        }
      }
      // Everything the source still lists has just had its `lastSeenAt` set to
      // `now`. What the venue has not re-confirmed in days is a candidate for
      // retirement — but only a candidate: our own discovery is incomplete
      // often enough that absence alone is not evidence, so each one's page is
      // asked directly and only a 404/410 takes the show off the site.
      // See lib/scrapers/staleShows.ts.
      //
      // A row the run has just re-filed under a new address is the exception:
      // its old page redirects rather than 404s, and its twin in this harvest
      // is all the evidence there will ever be.
      const delisted = canRetireShows(upserted)
        ? (await retireSupersededShows(theater.id, now, confirmed)) +
          (await retireVanishedShows(theater.id, now))
        : 0;

      await prisma.theater.update({
        where: { id: theater.id },
        data: { lastScrapedAt: now, lastScrapeOk: true, lastError: null },
      });
      return {
        theater: theater.slug,
        ok: true,
        found: shows.length,
        upserted,
        created,
        skippedLinkless,
        delisted,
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
        created: 0,
        skippedLinkless: 0,
        // A source that threw has said nothing about its calendar, so nothing
        // it used to list is retired on the strength of a failed run.
        delisted: 0,
        prices: emptyPriceAuditTally(),
        priceIssues: [],
        error,
      };
    }
  }
}
