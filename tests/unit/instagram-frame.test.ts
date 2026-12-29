// @vitest-environment node
import sharp from 'sharp';

import { feedCanvas, feedImage, storyImage } from '@/lib/instagram/frame';

const poster = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 4, background: { r: 200, g: 30, b: 30, alpha: 1 } } })
    .png()
    .toBuffer();

describe('feedCanvas', () => {
  it('leaves a poster Instagram already accepts alone', () => {
    expect(feedCanvas({ width: 1080, height: 1080 })).toEqual({ width: 1080, height: 1080 });
    expect(feedCanvas({ width: 1080, height: 1350 })).toEqual({ width: 1080, height: 1350 });
  });

  it('widens a tall poster and heightens a wide one, never cutting either', () => {
    expect(feedCanvas({ width: 857, height: 1080 })).toEqual({ width: 864, height: 1080 });
    expect(feedCanvas({ width: 1200, height: 400 })).toEqual({ width: 1200, height: 629 });
  });
});

describe('feedImage', () => {
  it.each([
    [857, 1080],
    [700, 1400],
    [1600, 5000],
    [3000, 500],
    [1000, 1000],
  ])('turns a %ix%i poster into a JPEG the feed accepts', async (width, height) => {
    const meta = await sharp(await feedImage(await poster(width, height))).metadata();
    expect(meta.format).toBe('jpeg');
    expect(meta.width).toBeLessThanOrEqual(1440);
    const ratio = meta.width / meta.height;
    expect(ratio).toBeGreaterThanOrEqual(0.8);
    expect(ratio).toBeLessThanOrEqual(1.91);
  });
});

describe('storyImage', () => {
  it('fills the screen whatever the shape of the poster', async () => {
    for (const [width, height] of [[857, 1080], [1600, 500], [500, 2000]]) {
      const meta = await sharp(await storyImage(await poster(width, height))).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 1080, 1920]);
    }
  });
});
