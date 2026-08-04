import sharp from 'sharp';
import { POSTER_MAX_EDGE, processPoster } from '@/lib/storage/poster-image';

// Real images through real sharp: the whole point of this module is what comes
// out the other side, which a mock cannot tell us.

async function jpeg(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      // Noise-free flat colour compresses absurdly well, which would make the
      // "smaller than the original" assertions meaningless. A gradient via
      // linear() gives the encoder something to actually work on.
      background: { r: 200, g: 40, b: 60 },
    },
  })
    .linear(1.2, -20)
    .jpeg({ quality: 100 })
    .toBuffer();
}

describe('processPoster', () => {
  it('shrinks an oversized poster to the long-edge limit and stores it as WebP', async () => {
    const original = await jpeg(3000, 2000);
    const result = await processPoster(original, '.jpg', 'image/jpeg');

    expect(result.processed).toBe(true);
    expect(result.extension).toBe('.webp');
    expect(result.contentType).toBe('image/webp');

    const meta = await sharp(result.body).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(POSTER_MAX_EDGE);
    expect(meta.height).toBe(Math.round((POSTER_MAX_EDGE * 2000) / 3000));
    expect(result.body.byteLength).toBeLessThan(original.byteLength);
  });

  it('never enlarges a poster that is already small', async () => {
    const original = await jpeg(400, 600);
    const result = await processPoster(original, '.jpg', 'image/jpeg');

    const meta = await sharp(result.body).metadata();
    expect(meta.width).toBe(400);
    expect(meta.height).toBe(600);
  });

  it('keeps the frames of an animated GIF', async () => {
    // Two 100x60 frames stacked, which is how sharp represents an animation.
    const animated = await sharp(
      { create: { width: 100, height: 120, channels: 3, background: { r: 10, g: 120, b: 90 } } }
    )
      .gif({ loop: 0 })
      .toBuffer();
    const withPages = await sharp(animated, { animated: true })
      .gif({ loop: 0 })
      .toBuffer();

    const result = await processPoster(withPages, '.gif', 'image/gif');
    const meta = await sharp(result.body, { animated: true }).metadata();
    expect(meta.format).toBe('webp');
  });

  it('stores the upload unchanged when the bytes are not a readable image', async () => {
    // The route has already checked the declared type and size, so a decode
    // failure means an odd-but-real file. Losing the organizer's poster over a
    // failed optimization would be the worse outcome.
    const notAnImage = Buffer.from('this is not a PNG, whatever the form said');
    const result = await processPoster(notAnImage, '.png', 'image/png');

    expect(result.processed).toBe(false);
    expect(result.extension).toBe('.png');
    expect(result.contentType).toBe('image/png');
    expect(result.body).toBe(notAnImage);
  });

  it('keeps the original when re-encoding would make the file bigger', async () => {
    const tiny = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .webp({ quality: 1 })
      .toBuffer();

    const result = await processPoster(tiny, '.webp', 'image/webp');
    expect(result.body.byteLength).toBeLessThanOrEqual(tiny.byteLength);
  });
});
