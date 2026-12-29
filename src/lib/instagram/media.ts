// Fetching the poster the post is built around.
//
// The address comes from a scraped page or an organizer and the download runs
// on our own runner, so it goes through fetchPublicImage, as the Telegram
// poster does: public https hosts only, every redirect checked, and size, time
// and type capped. What it hands on is the bytes of a real image.

import { fetchPublicImage, type Resolver, type Transport } from '@/lib/net/public-image';

/** Past this, a poster is a mistake rather than a poster. */
const MAX_BYTES = 12 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

/**
 * Some venue CDNs answer a bare fetch with a 403 and a browser UA with the
 * real image — the same trick the Telegram client needs.
 */
const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/131.0.0.0 Safari/537.36';

export type DownloadPosterOptions = {
  /** Tests replace the network and DNS; production uses the real ones. */
  transport?: Transport;
  resolve?: Resolver;
};

export async function downloadPoster(
  url: string,
  options: DownloadPosterOptions = {},
): Promise<Buffer> {
  const image = await fetchPublicImage(url, {
    maxBytes: MAX_BYTES,
    timeoutMs: TIMEOUT_MS,
    userAgent: BROWSER_UA,
    transport: options.transport,
    resolve: options.resolve,
  });
  return image.bytes;
}
