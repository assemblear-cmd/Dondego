import { LOCATION_CATEGORIES, type LocationCategory } from '@/lib/taxonomy';

// Turning a link an admin pasted into /admin/sources into a Theater row: URL
// cleanup, slug/name derivation and category validation. Kept free of Prisma
// and network calls so every rule here is unit-tested (tests/unit/source-input.test.ts);
// the route (src/app/api/admin/sources/route.ts) does the I/O.

export const MAX_SOURCE_NAME_CHARS = 120;
export const MAX_SOURCE_SLUG_CHARS = 60;

export type ParsedSourceUrl = { ok: true; url: string } | { ok: false; error: string };

// The scraper fetches whatever we store here from the server, so a link must
// point at a public website: no other protocols, no bare IPs, no LAN names.
const LOCAL_HOSTNAME = /^(?:localhost|.*\.(?:local|localhost|internal|home|lan))$/i;
const IP_LITERAL = /^\d{1,3}(?:\.\d{1,3}){3}$|^\[|:/;

/**
 * Normalizes a pasted link: adds a missing scheme, lowercases the host, drops
 * the fragment, and collapses a bare root to its origin so the same venue
 * pasted as "teatro.cl" and "https://teatro.cl/" is stored once.
 */
export function parseSourceUrl(raw: string): ParsedSourceUrl {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { ok: false, error: 'Paste a link to the venue or its events listing.' };

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false, error: 'That does not look like a link.' };
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, error: 'Only http(s) links can be scraped.' };
  }

  const host = url.hostname.toLowerCase();
  if (!host.includes('.') || LOCAL_HOSTNAME.test(host) || IP_LITERAL.test(host)) {
    return { ok: false, error: 'Enter a public website address, e.g. https://teatro.cl/cartelera.' };
  }

  url.hostname = host;
  url.hash = '';
  const normalized =
    url.pathname === '/' && !url.search ? `${url.protocol}//${url.host}` : url.toString();

  return { ok: true, url: normalized };
}

/** ASCII kebab-case, diacritics folded ("Teatro Ñuñoa" → "teatro-nunoa"). */
export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SOURCE_SLUG_CHARS)
    .replace(/-+$/g, '');
}

/** Host without the "www." prefix — the fallback display name for a source. */
export function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

/**
 * Slug for a new source: from the admin-supplied name when there is one (it
 * says more than the host on multi-tenant hosts like instagram.com), otherwise
 * from the domain minus its TLD — "www.gam.cl" → "gam", "teatrouc.uc.cl" →
 * "teatrouc-uc". Uniqueness is settled against the DB by the caller.
 */
export function baseSourceSlug(url: string, name?: string | null): string {
  const fromName = name ? slugify(name) : '';
  if (fromName) return fromName;

  const labels = hostLabel(url).split('.');
  const withoutTld = labels.length > 1 ? labels.slice(0, -1) : labels;
  return slugify(withoutTld.join('-')) || 'source';
}

const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  ntilde: 'ñ',
};

function decodeEntities(value: string): string {
  return value
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&([a-z]+);/gi, (whole, name: string) => HTML_ENTITIES[name.toLowerCase()] ?? whole);
}

/** The <title> of a fetched page, entity-decoded; null when there is none. */
export function htmlTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return null;
  const text = decodeEntities(match[1]).replace(/\s+/g, ' ').trim();
  return text || null;
}

// Page titles are usually "<section> | <venue>" or "<venue> – <section>". These
// words mark the section half, so the other half is the venue's name.
const GENERIC_TITLE_PART =
  /^(?:cartelera|carteleras|eventos?|agenda|programaci[óo]n|espect[áa]culos?|entradas|tickets?|events?|home|inicio|bienvenid[oa]s?|calendar(?:io)?|what'?s on|p[áa]gina \d+)$/i;

/**
 * Venue name guessed from a page title: the first segment that is not a
 * listing-page word ("Cartelera | Teatro Mori" → "Teatro Mori"). Returns null
 * when nothing usable is left, so the caller can fall back to the host.
 */
export function nameFromTitle(title: string | null | undefined): string | null {
  if (!title) return null;
  const parts = title
    .split(/\s*[|·•—–]\s*|\s+-\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const meaningful = parts.find((part) => !GENERIC_TITLE_PART.test(part));
  return (meaningful ?? parts[0]).slice(0, MAX_SOURCE_NAME_CHARS);
}

/** Keeps only known LOCATION_CATEGORIES slugs; falls back to "otros". */
export function parseLocationCategories(input: unknown): LocationCategory[] {
  const raw = Array.isArray(input) ? input : [];
  const valid = LOCATION_CATEGORIES.filter((category) => raw.includes(category));
  return valid.length > 0 ? [...valid] : ['otros'];
}
