// Downloads an image from an address that came from outside: a poster URL
// scraped from a venue page or typed by an organizer. The download runs on our
// own machines (the Telegram poster runs on a GitHub Actions runner), so the
// address must not be able to reach anything private from there: localhost,
// the internal network, or the cloud metadata service at 169.254.169.254.
//
// - Only https, on the default port, without credentials in the URL.
// - The host is checked against private and reserved ranges after DNS, inside
//   the connection itself (the `lookup` hook), so the address that is checked
//   is the address that is dialled. A literal IP is checked before that.
// - Redirects are followed by hand, at most MAX_REDIRECTS of them, and every
//   hop goes through the same checks.
// - The size is capped while reading, the whole download has one deadline,
//   and only JPEG, PNG and WebP come back.

import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import type { IncomingMessage } from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';

export class PublicFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PublicFetchError';
  }
}

const BLOCKED = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local, cloud metadata
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, broadcast
] as const) {
  BLOCKED.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 96], // unspecified, loopback, IPv4-compatible
  ['64:ff9b::', 96], // NAT64
  ['64:ff9b:1::', 48],
  ['100::', 64],
  ['2001::', 32], // Teredo
  ['2001:db8::', 32],
  ['2002::', 16], // 6to4
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['fec0::', 10],
  ['ff00::', 8], // multicast
] as const) {
  BLOCKED.addSubnet(network, prefix, 'ipv6');
}

/**
 * Whether an IP address is on the public internet. IPv4 addresses written as
 * IPv6 (::ffff:127.0.0.1) are judged as the IPv4 address they carry.
 */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return false;
  return !BLOCKED.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

type LookupCallback = (
  error: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;
export type Resolver = (
  hostname: string,
  options: { all: true; family?: number },
  callback: (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void,
) => void;

const systemResolver: Resolver = (hostname, options, callback) =>
  dnsLookup(hostname, options, callback);

/**
 * A `lookup` for https.request that refuses a host when any address it
 * resolves to is private. Refusing on any, not all, keeps a host that answers
 * with one public and one private address from being dialled on the second.
 */
export function guardedLookup(resolve: Resolver = systemResolver) {
  return (
    hostname: string,
    options: { all?: boolean; family?: number },
    callback: LookupCallback,
  ): void => {
    resolve(hostname, { all: true, family: options.family }, (error, addresses) => {
      if (error) return callback(error, []);
      if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a.address))) {
        return callback(new PublicFetchError('poster address resolves to a private network'), []);
      }
      if (options.all) return callback(null, addresses);
      return callback(null, addresses[0].address, addresses[0].family);
    });
  };
}

/** One request and its response, before any body is read. */
export type Hop = {
  status: number;
  location: string | null;
  contentType: string | null;
  contentLength: number | null;
  body: AsyncIterable<Uint8Array>;
  /** Drops the connection without reading the rest of the body. */
  discard(): void;
};

export type Transport = (
  url: URL,
  init: {
    lookup: ReturnType<typeof guardedLookup>;
    headers: Record<string, string>;
    signal: AbortSignal;
  },
) => Promise<Hop>;

function headerValue(response: IncomingMessage, name: string): string | null {
  const value = response.headers[name];
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

export const httpsTransport: Transport = (url, { lookup, headers, signal }) =>
  new Promise((resolve, reject) => {
    const request = https.request(
      url,
      // No shared agent: a kept-alive socket must never carry a later hop.
      { method: 'GET', headers, lookup: lookup as never, signal, agent: false },
      (response) => {
        const length = Number(headerValue(response, 'content-length'));
        resolve({
          status: response.statusCode ?? 0,
          location: headerValue(response, 'location'),
          contentType: headerValue(response, 'content-type'),
          contentLength: Number.isFinite(length) && length >= 0 ? length : null,
          body: response,
          discard: () => response.destroy(),
        });
      },
    );
    request.on('error', reject);
    request.end();
  });

const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const UNTYPED = new Set(['application/octet-stream', 'binary/octet-stream']);

/** An address the download may go to, or a PublicFetchError. */
function allowedUrl(raw: string, base?: URL): URL {
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    throw new PublicFetchError('poster address is not a URL');
  }
  if (url.protocol !== 'https:') throw new PublicFetchError('poster address is not https');
  if (url.username || url.password) throw new PublicFetchError('poster address carries credentials');
  if (url.port && url.port !== '443') throw new PublicFetchError('poster address uses a non-standard port');
  const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
  if (isIP(host) && !isPublicAddress(host)) {
    throw new PublicFetchError('poster address is a private network address');
  }
  return url;
}

function mediaType(header: string | null): string | null {
  const type = header?.split(';')[0].trim().toLowerCase();
  if (!type) return null;
  return type === 'image/jpg' ? 'image/jpeg' : type;
}

/** The image type the first bytes announce, for servers that do not say. */
function sniff(bytes: Buffer): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

async function readCapped(hop: Hop, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of hop.body) {
    size += chunk.byteLength;
    if (size > maxBytes) {
      hop.discard();
      throw new PublicFetchError(`poster is over ${Math.round(maxBytes / 1024)}KB`);
    }
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export type PublicImage = { bytes: Buffer; contentType: string };

export type FetchPublicImageOptions = {
  maxBytes: number;
  timeoutMs: number;
  userAgent?: string;
  /** Tests replace the network; production uses httpsTransport. */
  transport?: Transport;
  /** Tests replace DNS; production uses the system resolver. */
  resolve?: Resolver;
};

/** Downloads a JPEG, PNG or WebP image from a public https address. */
export async function fetchPublicImage(
  rawUrl: string,
  options: FetchPublicImageOptions,
): Promise<PublicImage> {
  const transport = options.transport ?? httpsTransport;
  const lookup = guardedLookup(options.resolve);
  const signal = AbortSignal.timeout(options.timeoutMs);
  const headers: Record<string, string> = { accept: 'image/jpeg,image/png,image/webp' };
  if (options.userAgent) headers['user-agent'] = options.userAgent;

  try {
    let url = allowedUrl(rawUrl);
    for (let redirects = 0; ; redirects++) {
      const hop = await transport(url, { lookup, headers, signal });

      if (REDIRECT_STATUSES.has(hop.status)) {
        hop.discard();
        if (!hop.location) throw new PublicFetchError('poster redirect has no Location');
        if (redirects >= MAX_REDIRECTS) throw new PublicFetchError('poster redirects too many times');
        url = allowedUrl(hop.location, url);
        continue;
      }
      if (hop.status < 200 || hop.status >= 300) {
        hop.discard();
        throw new PublicFetchError(`poster download returned HTTP ${hop.status}`);
      }

      const declared = mediaType(hop.contentType);
      if (declared && !IMAGE_TYPES.has(declared) && !UNTYPED.has(declared)) {
        hop.discard();
        throw new PublicFetchError(`poster is ${declared}, not an image`);
      }
      if (hop.contentLength !== null && hop.contentLength > options.maxBytes) {
        hop.discard();
        throw new PublicFetchError(`poster is over ${Math.round(options.maxBytes / 1024)}KB`);
      }

      const bytes = await readCapped(hop, options.maxBytes);
      if (bytes.length === 0) throw new PublicFetchError('poster download was empty');
      const contentType = declared && IMAGE_TYPES.has(declared) ? declared : sniff(bytes);
      if (!contentType) throw new PublicFetchError('poster is not a JPEG, PNG or WebP image');
      return { bytes, contentType };
    }
  } catch (error) {
    if (error instanceof PublicFetchError) throw error;
    if (signal.aborted) throw new PublicFetchError('poster download timed out');
    // A DNS or TLS failure: its message can carry the address, which belongs
    // in neither the run log nor a thrown error.
    throw new PublicFetchError('poster download failed');
  }
}
