import { Buffer } from 'node:buffer';
import { get as httpGet } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { connect as tlsConnect, rootCertificates } from 'node:tls';

// One place for how this crawler talks to the sources it reads: who it says it
// is, how long it waits, and how many pages it pulls at once. Every adapter
// used to repeat the same fetch options; a hung host must never stall a whole
// scan, so the timeout is not optional.

export const SCRAPER_USER_AGENT =
  'AfishaBot/1.0 (+https://expresscarwash.cl; theater repertoire aggregator)';

const DEFAULT_TIMEOUT_MS = 15000;

export interface FetchOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
}

async function get(url: string, options: FetchOptions = {}): Promise<Response> {
  const res = await fetch(url, {
    headers: { 'user-agent': SCRAPER_USER_AGENT, ...(options.headers ?? {}) },
    cache: 'no-store',
    signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res;
}

/** Page body as text. Throws on a non-2xx status or a timeout. */
export async function fetchText(url: string, options: FetchOptions = {}): Promise<string> {
  return (await get(url, options)).text();
}

/** Parsed JSON body. Throws on a non-2xx status, a timeout, or invalid JSON. */
export async function fetchJson<T>(url: string, options: FetchOptions = {}): Promise<T> {
  const res = await get(url, {
    ...options,
    headers: { accept: 'application/json', ...(options.headers ?? {}) },
  });
  return (await res.json()) as T;
}

/**
 * The status a page answers with, or null when the request never got an answer
 * at all (DNS failure, refused connection, timeout).
 *
 * Unlike the fetchers above this never throws: the caller is asking *whether*
 * the page is still there, so a 404 is an answer rather than a failure. Used by
 * the retirement check in lib/scrapers/staleShows.ts, which has to tell "this
 * event is gone" apart from "we could not reach the host".
 */
export async function probeStatus(url: string, options: FetchOptions = {}): Promise<number | null> {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': SCRAPER_USER_AGENT, ...(options.headers ?? {}) },
      redirect: 'follow',
      cache: 'no-store',
      signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    // The body is never read; releasing it keeps the connection from being held
    // open until the socket times out.
    await res.body?.cancel();
    return res.status;
  } catch {
    return null;
  }
}

/** Runs `fn` over every item, never more than `limit` at a time. */
export async function mapLimit<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>
): Promise<void> {
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

// ---- Incomplete certificate chains -----------------------------------------
//
// A handful of Chilean venue sites (culturallascondes.cl among them) serve only
// their leaf certificate and leave out the intermediate that signs it. Browsers
// and curl paper over this by fetching the missing certificate from the address
// the leaf names in its Authority Information Access extension; Node does not,
// so `fetch` fails with UNABLE_TO_VERIFY_LEAF_SIGNATURE and the source sat in
// the report as unreachable.
//
// This does the same fetch the browser would: read the AIA URL off the leaf,
// download the intermediate, and retry the request with it added to the trust
// store. Verification stays on throughout — what is repaired is the chain the
// server should have sent, not the checking of it.

const MISSING_INTERMEDIATE = /UNABLE_TO_VERIFY_LEAF_SIGNATURE|unable to verify the first certificate/i;

/** Hosts whose repaired chain has already been worked out this process. */
const repairedChains = new Map<string, string[] | null>();

function derToPem(der: Buffer): string {
  const body = der.toString('base64').match(/.{1,64}/g)?.join('\n') ?? '';
  return `-----BEGIN CERTIFICATE-----\n${body}\n-----END CERTIFICATE-----\n`;
}

/** The CA Issuers URL the host's leaf certificate points at, if it names one. */
function caIssuerUrl(host: string, timeoutMs: number): Promise<string | null> {
  return new Promise((resolve) => {
    // The certificate is read, not trusted: this connection only asks the leaf
    // where its issuer can be downloaded. The real request below verifies.
    const socket = tlsConnect(
      { host, port: 443, servername: host, rejectUnauthorized: false, timeout: timeoutMs },
      () => {
        const info = socket.getPeerCertificate()?.infoAccess ?? {};
        const url = info['CA Issuers - URI']?.[0] ?? null;
        socket.destroy();
        resolve(url && /^https?:\/\//.test(url) ? url : null);
      }
    );
    socket.on('error', () => resolve(null));
    socket.on('timeout', () => {
      socket.destroy();
      resolve(null);
    });
  });
}

function downloadDer(url: string, timeoutMs: number): Promise<Buffer | null> {
  return new Promise((resolve) => {
    // AIA URLs are plain http by design — the certificate is self-authenticating
    // (it either signs the leaf or it does not, which the TLS stack then checks).
    const req = httpGet(url, { timeout: timeoutMs }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return resolve(null);
      }
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
  });
}

async function chainFor(host: string, timeoutMs: number): Promise<string[] | null> {
  if (repairedChains.has(host)) return repairedChains.get(host)!;
  const issuerUrl = await caIssuerUrl(host, timeoutMs);
  const der = issuerUrl ? await downloadDer(issuerUrl, timeoutMs) : null;
  const chain = der && der.length > 0 ? [...rootCertificates, derToPem(der)] : null;
  repairedChains.set(host, chain);
  return chain;
}

/** A GET over https with an explicit trust store, following redirects. */
function getWithCa(
  url: string,
  ca: string[],
  options: FetchOptions,
  redirectsLeft = 3
): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      url,
      {
        method: 'GET',
        ca,
        timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        headers: { 'user-agent': SCRAPER_USER_AGENT, ...(options.headers ?? {}) },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = res.headers.location;
        if (status >= 300 && status < 400 && location && redirectsLeft > 0) {
          res.resume();
          return resolve(
            getWithCa(new URL(location, url).toString(), ca, options, redirectsLeft - 1)
          );
        }
        if (status < 200 || status >= 300) {
          res.resume();
          return reject(new Error(`HTTP ${status} fetching ${url}`));
        }
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error(`timeout fetching ${url}`));
    });
    req.end();
  });
}

/**
 * The page body, retrying once with the server's missing intermediate supplied
 * when — and only when — that is what the first attempt failed on. Every other
 * error, including a 404 or a timeout, is passed straight through.
 */
export async function fetchTextTolerantOfChain(
  url: string,
  options: FetchOptions = {}
): Promise<string> {
  try {
    return await fetchText(url, options);
  } catch (e) {
    const reason = [e, (e as { cause?: unknown })?.cause]
      .map((x) => (x instanceof Error ? `${x.message} ${(x as any).code ?? ''}` : String(x ?? '')))
      .join(' ');
    if (!MISSING_INTERMEDIATE.test(reason)) throw e;

    const host = new URL(url).hostname;
    const ca = await chainFor(host, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    if (!ca) throw e;
    return getWithCa(url, ca, options);
  }
}

/** As fetchTextTolerantOfChain, for a JSON body. */
export async function fetchJsonTolerantOfChain<T>(
  url: string,
  options: FetchOptions = {}
): Promise<T> {
  const body = await fetchTextTolerantOfChain(url, {
    ...options,
    headers: { accept: 'application/json', ...(options.headers ?? {}) },
  });
  return JSON.parse(body) as T;
}
