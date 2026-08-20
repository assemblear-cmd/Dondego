// Fetching the poster the post is built around.
//
// The images come from venue and ticketing CDNs, not from us, so this is
// deliberately forgiving about what comes back and strict about what it hands
// on: bytes, a real image content type, and nothing large enough to make the
// render step swap.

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

export type PosterImage = {
  buffer: Buffer;
  contentType: string;
  /** The `data:` URI the render page embeds, so no file access is needed. */
  dataUri: string;
};

const IMAGE_TYPES = /^image\/(jpeg|jpg|png|webp|gif|avif)$/i;

/** Content type by file extension, for servers that answer octet-stream. */
function guessType(url: string): string {
  const extension = url.split('?')[0].split('.').pop()?.toLowerCase();
  if (extension === 'png') return 'image/png';
  if (extension === 'webp') return 'image/webp';
  if (extension === 'avif') return 'image/avif';
  if (extension === 'gif') return 'image/gif';
  return 'image/jpeg';
}

export async function downloadPoster(url: string): Promise<PosterImage> {
  const response = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'user-agent': BROWSER_UA, accept: 'image/*,*/*;q=0.8' },
  });
  if (!response.ok) throw new Error(`poster download returned HTTP ${response.status}`);

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength === 0) throw new Error('poster download was empty');
  if (buffer.byteLength > MAX_BYTES) {
    throw new Error(`poster is ${Math.round(buffer.byteLength / 1024)}KB, too large to render`);
  }

  const header = response.headers.get('content-type')?.split(';')[0].trim() ?? '';
  const contentType = IMAGE_TYPES.test(header) ? header : guessType(url);

  return {
    buffer,
    contentType,
    dataUri: `data:${contentType};base64,${buffer.toString('base64')}`,
  };
}
