import sharp from 'sharp';

import { STORY_LINE_BOX, STORY_LINE_PATH } from '@/lib/instagram/story-line';

// Fitting an event's own poster into the shapes Instagram accepts.
//
// The poster is what gets posted: whole, with nothing drawn on it. A story also
// says where the tickets are, on the backdrop below the poster. Instagram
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
/**
 * The tallest a poster may stand in a story: a 4:5 one keeps the full width,
 * and what is left holds the line clear of the bars Instagram lays over the
 * top and the bottom of the screen.
 */
const STORY_ART_MAX_HEIGHT = 1400;
const STORY_LINE = { width: 760, height: 120, gap: 40, textWidth: 620 };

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

async function onBackdrop(poster: Buffer, canvas: Size): Promise<Buffer> {
  const art = await sharp(poster)
    .resize({ ...canvas, fit: 'inside' })
    .toBuffer();
  return sharp(poster)
    .resize({ ...canvas, fit: 'cover' })
    .blur(40)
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
    tooWide ? { width: FEED_MAX_WIDTH, height: FEED_MAX_HEIGHT } : canvas
  );
}

/** The line on a dark pill, so that it reads on a pale poster's backdrop too. */
function storyLine(): Buffer {
  const { width, height, textWidth } = STORY_LINE;
  const scale = textWidth / STORY_LINE_BOX.width;
  const x = (width - textWidth) / 2 - STORY_LINE_BOX.x * scale;
  const y = (height - STORY_LINE_BOX.height * scale) / 2 - STORY_LINE_BOX.y * scale;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<rect width="${width}" height="${height}" rx="${height / 2}" fill="#000" fill-opacity="0.6"/>` +
      `<path transform="translate(${x} ${y}) scale(${scale})" fill="#fff" d="${STORY_LINE_PATH}"/>` +
      '</svg>'
  );
}

export async function storyImage(poster: Buffer): Promise<Buffer> {
  const { data } = await decode(poster);
  const { data: art, info } = await sharp(data)
    .resize({ width: STORY.width, height: STORY_ART_MAX_HEIGHT, fit: 'inside' })
    .toBuffer({ resolveWithObject: true });
  // The poster and the line are centred together, as one block.
  const top = Math.round((STORY.height - info.height - STORY_LINE.gap - STORY_LINE.height) / 2);
  return sharp(data)
    .resize({ ...STORY, fit: 'cover' })
    .blur(40)
    .modulate({ brightness: 0.55 })
    .composite([
      { input: art, left: Math.round((STORY.width - info.width) / 2), top },
      {
        input: storyLine(),
        left: (STORY.width - STORY_LINE.width) / 2,
        top: top + info.height + STORY_LINE.gap,
      },
    ])
    .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
    .toBuffer();
}
