import sharp from 'sharp';

// Fitting an event's own poster into the shapes Instagram accepts.
//
// The poster is what gets posted: whole, with nothing drawn on it. Instagram
// only takes JPEG, and a feed picture only between 4:5 and 1.91:1, so a poster
// outside that range sits on a blurred copy of itself instead of being cropped
// — a poster is mostly type, and cropping cuts the name off the event.

const FEED_MIN_RATIO = 4 / 5;
const FEED_MAX_RATIO = 1.91;
/** Instagram scales anything wider down to this. */
const FEED_MAX_WIDTH = 1440;
/** The tallest feed picture at that width: 4:5. */
const FEED_MAX_HEIGHT = 1800;

const STORY = { width: 1080, height: 1920 };

type Size = { width: number; height: number };

/** The smallest canvas that holds the whole poster and that the feed accepts. */
export function feedCanvas({ width, height }: Size): Size {
  const ratio = width / height;
  if (ratio < FEED_MIN_RATIO) return { width: Math.ceil(height * FEED_MIN_RATIO), height };
  if (ratio > FEED_MAX_RATIO) return { width, height: Math.ceil(width / FEED_MAX_RATIO) };
  return { width, height };
}

/** Upright, opaque pixels: EXIF rotation applied, transparency on black. */
async function decode(poster: Buffer): Promise<{ data: Buffer; size: Size }> {
  const { data, info } = await sharp(poster)
    .rotate()
    .resize({ width: FEED_MAX_WIDTH, withoutEnlargement: true })
    .flatten({ background: '#000' })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { data, size: { width: info.width, height: info.height } };
}

async function onBackdrop(poster: Buffer, canvas: Size, brightness: number): Promise<Buffer> {
  const art = await sharp(poster)
    .resize({ ...canvas, fit: 'inside' })
    .toBuffer();
  return sharp(poster)
    .resize({ ...canvas, fit: 'cover' })
    .blur(40)
    .modulate({ brightness })
    .composite([{ input: art, gravity: 'centre' }])
    .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
    .toBuffer();
}

export async function feedImage(poster: Buffer): Promise<Buffer> {
  const { data, size } = await decode(poster);
  const canvas = feedCanvas(size);
  // Only a poster taller than 4:5 can need a canvas wider than it is itself.
  const tooWide = canvas.width > FEED_MAX_WIDTH;
  return onBackdrop(
    data,
    tooWide ? { width: FEED_MAX_WIDTH, height: FEED_MAX_HEIGHT } : canvas,
    1
  );
}

export async function storyImage(poster: Buffer): Promise<Buffer> {
  const { data } = await decode(poster);
  return onBackdrop(data, STORY, 0.55);
}
