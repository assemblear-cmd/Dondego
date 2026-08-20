// Making the automation move like a person.
//
// Instagram has no posting API for a personal account, so the post is made the
// way a person makes it: in a real browser, through the real UI. That only
// survives contact with reality if it also *behaves* like a person — a machine
// that fills a caption box in one paste, clicks dead-centre on every button and
// finishes the whole flow in 900ms is the easiest possible thing to spot.
//
// The timing and the paths are pure functions over an injectable RNG, so the
// distributions can be tested without a browser and a failing run can be
// replayed by seeding it.

import type { Locator, Page } from '@playwright/test';

export type Rng = () => number;

/**
 * mulberry32. Small, fast, and — the point here — reproducible, so a seeded
 * run types and moves identically twice.
 */
export function createRng(seed = Date.now() >>> 0): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uniform integer in [min, max]. */
export function jitter(rng: Rng, min: number, max: number): number {
  if (max <= min) return Math.round(min);
  return Math.round(min + rng() * (max - min));
}

/**
 * Sum of three uniforms — a cheap bell curve. Human pauses cluster around a
 * typical value with a long right tail, which a flat random never reproduces.
 */
export function aroundTypical(rng: Rng, typical: number, spread: number): number {
  const bell = (rng() + rng() + rng()) / 3;
  return Math.max(0, Math.round(typical + (bell - 0.5) * 2 * spread));
}

export type Keystroke = { char: string; delay: number };

export type TypingOptions = {
  /** Milliseconds per character for a fluent typist. */
  typical?: number;
  spread?: number;
  /** Chance of stopping to think mid-sentence. */
  thinkChance?: number;
};

/**
 * Per-character delays for one piece of text. Word boundaries and punctuation
 * get their own beat, and now and then the typist stops to think — which is
 * what a 2000-character caption actually looks like being written.
 */
export function typingPlan(text: string, rng: Rng, options: TypingOptions = {}): Keystroke[] {
  const typical = options.typical ?? 55;
  const spread = options.spread ?? 35;
  const thinkChance = options.thinkChance ?? 0.02;

  // Array.from, not split(''): the captions are full of emoji, and half a
  // surrogate pair is not a keystroke.
  return Array.from(text).map((char) => {
    let delay = aroundTypical(rng, typical, spread);
    if (char === ' ') delay += aroundTypical(rng, 25, 20);
    if ('.,!?:;…'.includes(char)) delay += aroundTypical(rng, 90, 60);
    if (char === '\n') delay += aroundTypical(rng, 180, 120);
    if (rng() < thinkChance) delay += jitter(rng, 400, 1400);
    return { char, delay };
  });
}

export type Point = { x: number; y: number };

/**
 * A cubic Bézier from `from` to `to` with the control points thrown off the
 * straight line, plus a little per-step noise. Real cursors arc and overshoot;
 * they do not interpolate linearly.
 */
export function mousePath(from: Point, to: Point, steps: number, rng: Rng): Point[] {
  const count = Math.max(2, Math.round(steps));
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy) || 1;
  // Perpendicular offset, scaled to the distance: a short hop bends barely at
  // all, a cross-screen sweep bends a lot.
  const bend = (rng() - 0.5) * Math.min(160, distance * 0.35);
  const nx = -dy / distance;
  const ny = dx / distance;

  const c1 = {
    x: from.x + dx * 0.3 + nx * bend,
    y: from.y + dy * 0.3 + ny * bend,
  };
  const c2 = {
    x: from.x + dx * 0.7 + nx * bend * 0.6,
    y: from.y + dy * 0.7 + ny * bend * 0.6,
  };

  const points: Point[] = [];
  for (let step = 0; step < count; step += 1) {
    const t = step / (count - 1);
    const inv = 1 - t;
    const x =
      inv ** 3 * from.x + 3 * inv ** 2 * t * c1.x + 3 * inv * t ** 2 * c2.x + t ** 3 * to.x;
    const y =
      inv ** 3 * from.y + 3 * inv ** 2 * t * c1.y + 3 * inv * t ** 2 * c2.y + t ** 3 * to.y;
    // The last point has to land exactly on the target, or the click misses.
    const noise = t === 0 || t === 1 ? 0 : 1.5;
    points.push({
      x: x + (rng() - 0.5) * noise,
      y: y + (rng() - 0.5) * noise,
    });
  }
  return points;
}

/** How long someone looks at a screen before acting on it. */
export function readingDelay(text: string, rng: Rng): number {
  // ~28 characters a second, floored so even an empty screen gets a beat.
  const base = 400 + (text.length / 28) * 1000;
  return Math.min(9000, aroundTypical(rng, base, base * 0.3));
}

/** Sleep. Separate so tests can assert on the plan without waiting for it. */
export async function idle(page: Page, ms: number): Promise<void> {
  await page.waitForTimeout(Math.max(0, ms));
}

export async function pause(page: Page, rng: Rng, min: number, max: number): Promise<void> {
  await idle(page, jitter(rng, min, max));
}

/** Tracks where the cursor is, because Playwright's mouse does not report it. */
export class HumanCursor {
  private position: Point;

  constructor(
    private readonly page: Page,
    private readonly rng: Rng,
    start: Point = { x: 12, y: 12 }
  ) {
    this.position = start;
  }

  async moveTo(target: Point): Promise<void> {
    const distance = Math.hypot(target.x - this.position.x, target.y - this.position.y);
    const steps = Math.min(40, Math.max(8, Math.round(distance / 22)));
    for (const point of mousePath(this.position, target, steps, this.rng)) {
      await this.page.mouse.move(point.x, point.y);
    }
    this.position = target;
  }

  /** Moves onto the element, settles, then clicks slightly off its centre. */
  async click(locator: Locator, options: { settle?: [number, number] } = {}): Promise<void> {
    await locator.waitFor({ state: 'visible' });
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (!box) throw new Error('cannot click an element with no box on screen');

    // Nobody hits the exact centre; aim for the middle half of the target.
    const target = {
      x: box.x + box.width * (0.3 + this.rng() * 0.4),
      y: box.y + box.height * (0.3 + this.rng() * 0.4),
    };
    await this.moveTo(target);
    const [min, max] = options.settle ?? [90, 320];
    await idle(this.page, jitter(this.rng, min, max));
    await this.page.mouse.down();
    // Button-press duration, which is a real and measurable human signal.
    await idle(this.page, jitter(this.rng, 45, 130));
    await this.page.mouse.up();
  }

  async type(locator: Locator, text: string, options: TypingOptions = {}): Promise<void> {
    await this.click(locator);
    await idle(this.page, jitter(this.rng, 200, 700));
    for (const stroke of typingPlan(text, this.rng, options)) {
      await this.page.keyboard.type(stroke.char);
      await idle(this.page, stroke.delay);
    }
  }

  /** A short wander with no purpose, which is most of what a real session is. */
  async wander(): Promise<void> {
    const viewport = this.page.viewportSize();
    if (!viewport) return;
    const stops = jitter(this.rng, 1, 3);
    for (let stop = 0; stop < stops; stop += 1) {
      await this.moveTo({
        x: jitter(this.rng, 40, viewport.width - 40),
        y: jitter(this.rng, 40, viewport.height - 40),
      });
      await idle(this.page, jitter(this.rng, 120, 600));
    }
  }
}
