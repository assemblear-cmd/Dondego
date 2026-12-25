// Reads the violation reports browsers send for the Report-Only script policy
// (src/lib/csp.mjs) and boils each one down to what tells violations apart.
// The policy names a report-uri, so each report is one object,
// {"csp-report": {"document-uri": …, …}}, sent as application/csp-report.
//
// Anyone can post to the report route, so every field is treated as untrusted
// text: control characters are dropped, lengths are capped, and addresses lose
// their query string and fragment. A page address can carry a token (a Stripe
// return page carries the checkout session id), and it says nothing about which
// script was refused anyway.

/** Largest report body the route reads. A real report is well under 2 KB. */
export const MAX_CSP_REPORT_BYTES = 16 * 1024;

export type CspViolation = {
  /** The directive that would have refused it, e.g. script-src-elem. */
  directive: string;
  /** What was refused: an address without query, or inline / eval. */
  blocked: string | null;
  /** Path of the page it happened on. */
  page: string;
  /** Script file the violation came from, without query. */
  source: string | null;
  line: number | null;
  column: number | null;
  /** First characters of a refused inline script or handler. */
  sample: string | null;
  /** "report" for the Report-Only policy, "enforce" for an enforced one. */
  disposition: string | null;
};

// Words browsers put where an address would go when no file was involved.
const BLOCKED_KEYWORDS = new Set([
  'inline',
  'eval',
  'wasm-eval',
  'self',
  'data',
  'blob',
  'trusted-types-policy',
  'trusted-types-sink',
]);

// Browser extensions inject their own scripts into every page they run on.
// Their reports say nothing about the site, and there would be a lot of them.
const EXTENSION_SCHEMES = new Set([
  'chrome-extension',
  'moz-extension',
  'safari-extension',
  'safari-web-extension',
  'ms-browser-extension',
]);

const DIRECTIVE_RE = /^[a-z][a-z-]{0,39}$/;

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return clean ? clean.slice(0, max) : null;
}

function count(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 10_000_000 ? n : null;
}

/** An address cut to origin and path; other schemes are cut to the scheme. */
function address(value: unknown): string | null {
  const raw = text(value, 4096);
  if (!raw) return null;
  if (BLOCKED_KEYWORDS.has(raw)) return raw;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol === 'https:' || url.protocol === 'http:') {
    return `${url.origin}${url.pathname}`.slice(0, 300);
  }
  return url.protocol.slice(0, -1).slice(0, 40);
}

function pagePath(value: unknown): string | null {
  const raw = text(value, 4096);
  if (!raw) return null;
  try {
    return new URL(raw).pathname.slice(0, 300);
  } catch {
    return null;
  }
}

function directiveOf(effective: unknown, violated: unknown): string | null {
  // Older browsers send only violated-directive, which is the whole directive
  // with its sources ("script-src 'self' …"); its first word is the name.
  const raw = text(effective, 200) ?? text(violated, 200)?.split(/\s/)[0] ?? null;
  return raw && DIRECTIVE_RE.test(raw) ? raw : null;
}

function isExtension(value: string | null): boolean {
  return value !== null && EXTENSION_SCHEMES.has(value);
}

function violation(fields: {
  directive: string | null;
  blocked: string | null;
  page: string | null;
  source: string | null;
  line: number | null;
  column: number | null;
  sample: string | null;
  disposition: string | null;
}): CspViolation | null {
  const { directive, page } = fields;
  if (!directive || !page) return null;
  if (isExtension(fields.blocked) || isExtension(fields.source)) return null;
  return { ...fields, directive, page };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The violation in a parsed report body, or null for anything that is not a
 * CSP violation report or that comes from a browser extension.
 */
export function parseCspReport(payload: unknown): CspViolation | null {
  if (!isRecord(payload) || !isRecord(payload['csp-report'])) return null;
  const report = payload['csp-report'];
  return violation({
    directive: directiveOf(report['effective-directive'], report['violated-directive']),
    blocked: address(report['blocked-uri']),
    page: pagePath(report['document-uri']),
    source: address(report['source-file']),
    line: count(report['line-number']),
    column: count(report['column-number']),
    sample: text(report['script-sample'], 60),
    disposition: text(report.disposition, 20),
  });
}
