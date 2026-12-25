// Reading values out of server-rendered markup.
//
// These sites are parsed with regexes rather than a DOM: the scan runs over
// every source in the catalogue and only ever needs a handful of fields per
// page, so a full parse would cost far more than it returns. Each helper is
// deliberately forgiving — a source that changes its markup should yield
// nothing, not throw.

export function asArray<T>(v: T | T[] | undefined | null): T[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

/** A numeric entity's character, or the entity itself when it is not one. */
function codePoint(value: number, fallback: string): string {
  if (!Number.isFinite(value) || value < 1 || value > 0x10ffff) return fallback;
  try {
    return String.fromCodePoint(value);
  } catch {
    return fallback;
  }
}

/** Entities resolved, with the markup and the whitespace left as they are. */
function resolveEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    // PuntoTicket writes every accent as a numeric entity ("Reggaet&#243;n"),
    // so these are resolved wholesale rather than one character at a time.
    .replace(/&#x([0-9a-f]+);/gi, (whole, hex: string) => codePoint(parseInt(hex, 16), whole))
    .replace(/&#(\d+);/g, (whole, digits: string) => codePoint(parseInt(digits, 10), whole))
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&aacute;/g, 'á').replace(/&eacute;/g, 'é').replace(/&iacute;/g, 'í')
    .replace(/&oacute;/g, 'ó').replace(/&uacute;/g, 'ú').replace(/&ntilde;/g, 'ñ')
    .replace(/&Aacute;/g, 'Á').replace(/&Eacute;/g, 'É').replace(/&Iacute;/g, 'Í')
    .replace(/&Oacute;/g, 'Ó').replace(/&Uacute;/g, 'Ú').replace(/&Ntilde;/g, 'Ñ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

/** Text of an HTML fragment: entities resolved, tags and runs of space gone. */
export function decodeEntities(s: string): string {
  return resolveEntities(s)
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

/**
 * Like stripTags, but keeps the line breaks <br> and </p> stood for. Runs of
 * spaces still collapse; newlines do not, so a description written as
 * paragraphs reads as paragraphs instead of one glued block. Ticketplus
 * publishes its own JSON-LD `description` already flattened this way
 * ("...NacionalAv. Vicuña Mackenna 20..."), which is why the adapters read the
 * marked-up block on the page instead.
 */
export function htmlText(html: string): string {
  return resolveEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|h[1-6]|tr)>/gi, '\n\n')
      .replace(/<[^>]+>/g, ' ')
  )
    // Collapse horizontal whitespace only; \s would eat the newlines above.
    .replace(/[^\S\n]+/g, ' ')
    // Dropping an inline tag leaves a space the writer never typed:
    // "<strong>S. Prokofiev</strong>: Sinfonía" would read "Prokofiev :".
    .replace(/ +([,.:;!?)])/g, '$1')
    .replace(/ *\n */g, '\n')
    // Blank lines beyond one carry no meaning and cost a lot of screen.
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Content of a <meta> tag by property/name, in either attribute order. */
export function metaContent(html: string, key: string): string | null {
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

/**
 * A Chilean peso amount as printed — "$ 28.750", "28.750", "1.234,50". The dot
 * groups thousands in es-CL, so it is never a decimal point here.
 */
export function parseClpAmount(value: unknown): number | null {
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

/** Resolves a possibly-relative href against the site it was found on. */
export function absoluteUrl(href: string, base: string): string | null {
  const value = href.trim();
  if (!value || value.startsWith('#') || value.startsWith('javascript:')) return null;
  try {
    return new URL(value, base).toString();
  } catch {
    return null;
  }
}

/** Lowercase and strip accents, so "Bío Bío" and "Bio Bio" compare equal. */
export function foldText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
