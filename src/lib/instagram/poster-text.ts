import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import sharp from 'sharp';

// Whether a poster says what it is a poster for.
//
// Most do. The rest are a photograph, and a story shows nothing but the picture,
// so nobody could tell what they are looking at. "Has any text" is not the
// question: a festival prints its own name and "Enero 2027" on the photograph of
// every play it brings, and the play is still nameless.

/**
 * A poster with this many letters on it was designed to be read, whatever the
 * event's title says. Measured on 123 posters from the site: a photograph with a
 * festival's branding holds up to 59.
 */
const DESIGNED_LETTERS = 65;

/** Words that say what kind of thing or when, and so name no event. */
const GENERIC = new Set(
  (
    'teatro festival ciclo fitam mil obra show concierto gira tour santiago chile sala club ' +
    'lunes martes miercoles jueves viernes sabado domingo enero febrero marzo abril mayo junio ' +
    'julio agosto septiembre octubre noviembre diciembre hrs del los las una con por para the and'
  ).split(' ')
);

/** Lower case, no accents, and nothing but letters and digits between spaces. */
export function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** The fewest edits that turn `word` into some stretch of `text`. */
function distanceWithin(word: string, text: string): number {
  // Row by row over the word; a match may start anywhere, hence the zeros.
  let row = new Array<number>(text.length + 1).fill(0);
  for (let i = 1; i <= word.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= text.length; j += 1) {
      next[j] = Math.min(
        row[j - 1] + (word[i - 1] === text[j - 1] ? 0 : 1),
        row[j] + 1,
        next[j - 1] + 1
      );
    }
    row = next;
  }
  return Math.min(...row);
}

/** The words of a title that name the event: "Tosca" in "Tosca: FITAM 2027". */
function namingWords(title: string): string[] {
  const parts = title.split(/\s+[-–—/@]\s+|:\s|[★|·]/);
  for (const part of parts) {
    const words = plain(part)
      .split(' ')
      .filter((word) => word.length > 2 && !GENERIC.has(word) && !/^\d+$/.test(word));
    if (words.length > 0) return words;
  }
  return [];
}

/** Whether these lines, read off a poster, already tell what the event is. */
export function saysWhatItIs(lines: string[], title: string): boolean {
  // Run together, because display type is often read without its spaces.
  const text = plain(lines.join(' ')).replace(/ /g, '');
  if (text.length >= DESIGNED_LETTERS) return true;

  const words = namingWords(title);
  // A misread letter is forgiven in a word long enough to survive it.
  const found = words.filter((word) => distanceWithin(word, text) <= Math.floor(word.length / 5));
  return found.length > words.length / 2;
}

const READER = join('tools', 'poster-ocr', 'read.mjs');
const TIMEOUT_MS = 90_000;

/** The lines of text on a poster. Throws when the reader is not installed. */
export async function readPosterText(poster: Buffer): Promise<string[]> {
  const dir = await mkdtemp(join(tmpdir(), 'poster-'));
  try {
    const file = join(dir, 'poster.png');
    await sharp(poster)
      .rotate()
      .resize({ width: 1200, height: 1200, fit: 'inside' })
      .flatten({ background: '#000' })
      .png()
      .toFile(file);
    const { stdout } = await promisify(execFile)(process.execPath, [READER, file], {
      timeout: TIMEOUT_MS,
      // Not the whole environment: it holds the account's token.
      env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
    });
    return JSON.parse(stdout) as string[];
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
