import sharp from 'sharp';

// Posters are uploaded at whatever size the organizer's phone or design tool
// produced — up to the route's 5 MB cap — and then drawn into tiles a few
// hundred pixels wide. Nothing downsizes them on the way out: the site serves
// covers with a plain <img>, so the browser downloads the original for a
// thumbnail. Shrinking once here is what keeps that from being the site's
// largest running cost.

/**
 * Long edge of the stored poster. The largest place a cover is drawn is the
 * banner on the event page, full-bleed at 21:9; 1600px covers that on a 2x
 * display without keeping print-sized artwork around.
 */
export const POSTER_MAX_EDGE = 1600;
export const POSTER_QUALITY = 80;

export type ProcessedPoster = {
  body: Buffer;
  extension: string;
  contentType: string;
  /** False when the image was stored as uploaded because processing failed. */
  processed: boolean;
};

/**
 * Downsizes to WebP. Animated GIFs keep their frames (WebP carries animation
 * too), and EXIF orientation is applied rather than stored — a poster shot on a
 * phone otherwise arrives sideways in every browser that ignores the tag.
 *
 * Falls back to the original bytes if sharp cannot read the file. The upload
 * has already been checked for type and size, so a decode failure means an
 * unusual-but-valid image, and storing it as-is beats rejecting the organizer's
 * poster over an optimization.
 */
export async function processPoster(
  input: Buffer,
  originalExtension: string,
  originalContentType: string
): Promise<ProcessedPoster> {
  try {
    const animated = originalContentType === 'image/gif';
    const body = await sharp(input, { animated })
      .rotate()
      .resize(POSTER_MAX_EDGE, POSTER_MAX_EDGE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: POSTER_QUALITY })
      .toBuffer();

    // A tiny, already-optimized poster can come out larger as WebP. Keeping the
    // bigger file would be the opposite of the point.
    if (body.byteLength >= input.byteLength) {
      return {
        body: input,
        extension: originalExtension,
        contentType: originalContentType,
        processed: false,
      };
    }

    return { body, extension: '.webp', contentType: 'image/webp', processed: true };
  } catch (error) {
    console.error('Poster processing failed; storing the upload unchanged:', error);
    return {
      body: input,
      extension: originalExtension,
      contentType: originalContentType,
      processed: false,
    };
  }
}
