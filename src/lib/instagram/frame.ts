import { join } from 'node:path';

import sharp, { type OverlayOptions } from 'sharp';

import { STICKER_HEIGHT } from '@/lib/instagram/storrito';
import type { StoryLabel } from '@/lib/instagram/story-label';
import { truncate } from '@/lib/poster/event';

// Fitting an event's own poster into the shapes Instagram accepts.
//
// The poster is what gets posted: whole, with nothing drawn on it. A story also
// gives the event's address or leaves room for a link sticker, and names the
// event when the poster does not, on the backdrop below the poster. Instagram only takes JPEG, and a feed picture only
// between 4:5 and 1.91:1, so a poster outside that range sits on a blurred copy
// of itself instead of being cropped — a poster is mostly type, and cropping
// cuts the name off the event.

const FEED_MIN_RATIO = 4 / 5;
const FEED_MAX_RATIO = 1.91;
/** Instagram scales anything wider down to this. */
const FEED_MAX_WIDTH = 1440;
/** The tallest feed picture at that width: 4:5. */
const FEED_MAX_HEIGHT = 1800;

const STORY = { width: 1080, height: 1920 };
/**
 * The part of a story's screen that Instagram leaves alone. Above it are the
 * progress bar and the account's name; below it, on a long phone, the reply
 * field.
 */
const STORY_SAFE = { top: 160, bottom: 1740 };
/** Higher for a link sticker, which has to be tapped and not only read. */
const STICKER_BOTTOM = 1620;
const STORY_GAP = 44;
/** The widest a line of text may run. */
const STORY_TEXT_WIDTH = 920;
const STORY_TITLE = { sizes: [84, 72, 62, 54], maxHeight: 250, maxChars: 110 };
const STORY_KIND_SIZE = 46;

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

type Picture = { data: Buffer; width: number; height: number };

/**
 * Set in the site's own title face, from the file beside this one: the story is
 * drawn on a GitHub runner, where the fonts are whatever is installed.
 */
const FONT_FILE = join(process.cwd(), 'src/lib/instagram/fonts/PTSerif-Bold.ttf');

async function setText(text: string, size: number, opacity = 1): Promise<Picture> {
  // The text goes into markup, and a title comes from somebody else's page.
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const { data, info } = await sharp({
    text: {
      // No ligatures: the address is copied by eye, and "fi" has to be two letters.
      text:
        `<span foreground="white" alpha="${Math.round(opacity * 100)}%" font_features="liga=0">` +
        `${escaped}</span>`,
      font: `PT Serif Bold ${size}`,
      fontfile: FONT_FILE,
      width: STORY_TEXT_WIDTH,
      align: 'centre',
      // One point is one pixel.
      dpi: 72,
      rgba: true,
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** The title as large as it goes without taking the screen from the poster. */
async function setTitle(title: string): Promise<Picture> {
  const text = truncate(title, STORY_TITLE.maxChars);
  let set: Picture | null = null;
  for (const size of STORY_TITLE.sizes) {
    set = await setText(text, size);
    if (set.height <= STORY_TITLE.maxHeight) break;
  }
  return set as Picture;
}

/** The address on a dark pill, so that it reads on a pale poster's backdrop too. */
async function addressPill(address: string): Promise<Picture> {
  const [lead, line] = await Promise.all([
    setText('Entradas e info: link en la bio', 34, 0.85),
    setText(address, 56),
  ]);
  const width = Math.max(lead.width, line.width) + 120;
  const height = 150;
  const pill = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<rect width="${width}" height="${height}" rx="44" fill="#000" fill-opacity="0.6"/></svg>`
  );
  const data = await sharp(pill)
    .composite([
      { input: lead.data, left: Math.round((width - lead.width) / 2), top: 26 },
      { input: line.data, left: Math.round((width - line.width) / 2), top: 76 },
    ])
    .png()
    .toBuffer();
  return { data, width, height };
}

export type StoryText = {
  /**
   * The event's short address, "dondego.cl/ig/7kdo0w", or null to leave its
   * place empty for a link sticker.
   */
  address: string | null;
  /** Set when the poster does not name its event. */
  label?: StoryLabel | null;
};

export type StoryPicture = {
  image: Buffer;
  /** Where the address stands or the sticker goes, in pixels from the top. */
  linkTop: number;
};

export async function storyImage(
  poster: Buffer,
  { address, label }: StoryText
): Promise<StoryPicture> {
  const { data } = await decode(poster);
  const bottom = address ? STORY_SAFE.bottom : STICKER_BOTTOM;

  // Everything below the poster, each with the space above it.
  const below: [number, Picture][] = [];
  if (label) {
    below.push([STORY_GAP, await setTitle(label.title)]);
    below.push([32, await setText(label.kind, STORY_KIND_SIZE, 0.85)]);
  }
  if (address) below.push([STORY_GAP, await addressPill(address)]);
  const belowHeight = below.reduce(
    (sum, [gap, { height }]) => sum + gap + height,
    address ? 0 : STORY_GAP + STICKER_HEIGHT
  );

  // The poster takes what is left, and gives up size rather than an edge.
  const { data: art, info } = await sharp(data)
    .resize({
      width: STORY.width,
      height: bottom - STORY_SAFE.top - belowHeight,
      fit: 'inside',
    })
    .toBuffer({ resolveWithObject: true });

  // The poster and its words are centred together, as one block.
  const blockHeight = info.height + belowHeight;
  let top = Math.round((STORY_SAFE.top + bottom - blockHeight) / 2);
  const linkTop = top + blockHeight - (address ? below[below.length - 1][1].height : STICKER_HEIGHT);
  const centred = (picture: { width: number }) => Math.round((STORY.width - picture.width) / 2);
  const layers: OverlayOptions[] = [{ input: art, left: centred(info), top }];
  top += info.height;
  for (const [gap, picture] of below) {
    layers.push({ input: picture.data, left: centred(picture), top: top + gap });
    top += gap + picture.height;
  }

  const image = await sharp(data)
    .resize({ ...STORY, fit: 'cover' })
    .blur(40)
    .modulate({ brightness: 0.45 })
    .composite(layers)
    .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
    .toBuffer();
  return { image, linkTop };
}
