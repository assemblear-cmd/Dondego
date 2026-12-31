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
  const address = 'dondego.cl/ig/7kdo0w';
  const rowOf = (image: Buffer) => async (top: number, height: number) => {
    const strip = await sharp(image).extract({ left: 160, top, width: 760, height }).toBuffer();
    return (await sharp(strip).stats()).channels[1];
  };

  it('writes the address on the backdrop and leaves the poster whole', async () => {
    // The 1080x1350 poster stands at 178, the address at 1572.
    const row = rowOf(await storyImage(await poster(800, 1000), { address }));
    // Nothing but the poster's own flat colour where the poster is…
    expect((await row(188, 1330)).stdev).toBeLessThan(2);
    // …white words below it, and bare backdrop below those.
    expect((await row(1572, 150)).max).toBeGreaterThan(240);
    expect((await row(1730, 180)).max).toBeLessThan(60);
  });

  it('names the event between the poster and the address, clear of the reply field', async () => {
    const label = { title: 'Tristán & Isolda <en concierto>', kind: 'Ópera' };
    const square = await poster(1000, 1000);
    const bare = rowOf(await storyImage(square, { address }));
    const named = rowOf(await storyImage(square, { address, label }));
    // Both blocks are centred in the same space, so the named one starts higher.
    expect((await bare(1300, 40)).stdev).toBeLessThan(2);
    expect((await named(1300, 120)).max).toBeGreaterThan(240);
    expect((await named(1750, 160)).max).toBeLessThan(60);
  });

  it('keeps a title of any length on the screen', async () => {
    const label = { title: 'Una convocatoria larguísima para proyectos '.repeat(12), kind: 'Charla' };
    const row = rowOf(await storyImage(await poster(500, 2000), { address, label }));
    expect((await row(1750, 160)).max).toBeLessThan(60);
  });

  it('fills the screen whatever the shape of the poster', async () => {
    for (const [width, height] of [[857, 1080], [1600, 500], [500, 2000]]) {
      const meta = await sharp(await storyImage(await poster(width, height), { address })).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 1080, 1920]);
    }
  });
});
