import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Locator, Page } from '@playwright/test';

import { INSTAGRAM_ORIGIN, type BrowserSession } from '@/lib/instagram/browser';
import { idle, jitter, readingDelay } from '@/lib/instagram/human';

// Driving Instagram's own create flow.
//
// Everything here is a guess about somebody else's DOM, and that DOM changes
// without notice. Two things keep this repairable rather than mysterious:
// every control is looked up through a *list* of candidate selectors — Spanish
// and English labels, aria first and visible text second — and a step that
// finds none of them says which control it was looking for and leaves a
// screenshot next to the run.
//
// The account is Chilean, so the Spanish labels are listed first: they are the
// ones that will match.

export class InstagramFlowError extends Error {}

/** Waits out the whole list before failing, so a slow dialog is not misread. */
const STEP_TIMEOUT_MS = 30_000;

const SELECTORS = {
  createEntry: [
    'svg[aria-label="Nueva publicación"]',
    'svg[aria-label="New post"]',
    'a[href="/create/select/"]',
    'div[role="button"]:has-text("Crear")',
    'div[role="button"]:has-text("Create")',
  ],
  // The submenu Instagram shows when "Create" can mean more than one thing.
  createPost: [
    'div[role="dialog"] a[href="/create/style/"]',
    'div[role="menu"] :text-is("Publicación")',
    'div[role="menu"] :text-is("Post")',
    ':text-is("Publicación")',
    ':text-is("Post")',
  ],
  createStory: [
    'div[role="menu"] :text-is("Historia")',
    'div[role="menu"] :text-is("Story")',
    ':text-is("Historia")',
    ':text-is("Story")',
  ],
  selectFromComputer: [
    'button:has-text("Seleccionar desde el computador")',
    'button:has-text("Seleccionar desde el equipo")',
    'button:has-text("Select from computer")',
    'button:has-text("Select From Computer")',
    'div[role="dialog"] button:has-text("Seleccionar")',
  ],
  next: [
    'div[role="dialog"] div[role="button"]:text-is("Siguiente")',
    'div[role="dialog"] div[role="button"]:text-is("Next")',
    'div[role="dialog"] button:text-is("Siguiente")',
    'div[role="dialog"] button:text-is("Next")',
  ],
  caption: [
    'div[role="dialog"] textarea[aria-label*="pie de foto" i]',
    'div[role="dialog"] div[aria-label*="pie de foto" i][contenteditable="true"]',
    'div[role="dialog"] div[aria-label*="Write a caption" i][contenteditable="true"]',
    'div[role="dialog"] textarea[aria-label*="caption" i]',
    'div[role="dialog"] div[contenteditable="true"]',
  ],
  share: [
    'div[role="dialog"] div[role="button"]:text-is("Compartir")',
    'div[role="dialog"] div[role="button"]:text-is("Share")',
    'div[role="dialog"] button:text-is("Compartir")',
    'div[role="dialog"] button:text-is("Share")',
  ],
  shareStory: [
    'div[role="dialog"] div[role="button"]:has-text("Añadir a tu historia")',
    'div[role="dialog"] div[role="button"]:has-text("Add to your story")',
    'div[role="dialog"] div[role="button"]:has-text("Compartir en historia")',
    'div[role="dialog"] div[role="button"]:has-text("Share to story")',
    'div[role="dialog"] div[role="button"]:text-is("Compartir")',
    'div[role="dialog"] div[role="button"]:text-is("Share")',
  ],
} satisfies Record<string, string[]>;

/** Wording Instagram uses to confirm the post actually went out. */
const POSTED_MARKERS = [
  'Se compartió tu publicación',
  'Tu publicación se compartió',
  'Your post has been shared',
  'Se compartió tu historia',
  'Your story has been shared',
  'Se ha compartido',
];

/**
 * First selector in the list that resolves to something on screen. Waits on
 * the list as a whole rather than on each candidate in turn, so a dialog that
 * is merely slow is not mistaken for a missing one.
 */
async function firstVisible(page: Page, candidates: string[], what: string): Promise<Locator> {
  const deadline = Date.now() + STEP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    for (const selector of candidates) {
      const locator = page.locator(selector).first();
      if (await locator.isVisible().catch(() => false)) return locator;
    }
    await page.waitForTimeout(250);
  }
  throw new InstagramFlowError(
    `Could not find the "${what}" control. Instagram's UI has probably changed; the selectors ` +
      `tried were: ${candidates.join(' | ')}`
  );
}

/** Same, but absence is an answer rather than a failure. */
async function optional(page: Page, candidates: string[], waitMs = 2500): Promise<Locator | null> {
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    for (const selector of candidates) {
      const locator = page.locator(selector).first();
      if (await locator.isVisible().catch(() => false)) return locator;
    }
    await page.waitForTimeout(200);
  }
  return null;
}

/**
 * A screenshot and the page's text at the moment a step failed. Without this,
 * a selector that stopped matching is a stack trace and nothing else.
 */
export async function captureFailure(page: Page, dir: string, label: string): Promise<string[]> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const base = join(dir, `${label}-${stamp}`);
  const written: string[] = [];
  try {
    mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: `${base}.png`, fullPage: false });
    written.push(`${base}.png`);
    writeFileSync(`${base}.txt`, await page.locator('body').innerText().catch(() => ''), 'utf8');
    written.push(`${base}.txt`);
  } catch {
    // Diagnostics are best-effort: never let them replace the real error.
  }
  return written;
}

async function openCreateMenu(session: BrowserSession): Promise<void> {
  const { page, cursor, rng } = session;
  const entry = await firstVisible(page, SELECTORS.createEntry, 'Create');
  // The icon itself is not the control; the link or button wrapping it is.
  const wrapper =
    (await entry.evaluate((node) => node.tagName.toLowerCase()).catch(() => '')) === 'svg'
      ? entry.locator('xpath=ancestor::*[@role="link" or @role="button" or self::a][1]')
      : entry;
  const target = (await wrapper.count()) > 0 ? wrapper.first() : entry;
  await cursor.click(target);
  await idle(page, jitter(rng, 700, 1800));
}

/** Clicks the control that opens the file dialog and hands it the file. */
async function attachFile(session: BrowserSession, imagePath: string): Promise<void> {
  const { page, cursor, rng } = session;
  const button = await firstVisible(page, SELECTORS.selectFromComputer, 'Select from computer');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: STEP_TIMEOUT_MS }),
    cursor.click(button),
  ]);
  // Picking a file out of a real file dialog is never instant.
  await idle(page, jitter(rng, 900, 2400));
  await chooser.setFiles(imagePath);
  await idle(page, jitter(rng, 1500, 3200));
}

async function clickNext(session: BrowserSession, times: number): Promise<void> {
  const { page, cursor, rng } = session;
  for (let step = 0; step < times; step += 1) {
    const next = await firstVisible(page, SELECTORS.next, 'Next');
    await cursor.click(next);
    // The crop and filter screens each take a moment to settle, and a person
    // looks at what appeared before moving on.
    await idle(page, jitter(rng, 1400, 3000));
  }
}

/**
 * Waits for Instagram to say, in words, that the post went out.
 *
 * A closed dialog used to count as confirmation here. It cannot: the dialog is
 * equally absent when the flow failed, when it was dismissed, and when the
 * composer never opened, and on 2026-08-25 that read a run in which nothing
 * was published as a success. Only the toast counts now, and for a feed post
 * even that is a fallback -- `confirmOnProfile` is the real check.
 */
async function confirmPosted(page: Page, timeoutMs = 45_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const body = await page.locator('body').innerText().catch(() => '');
    if (POSTED_MARKERS.some((marker) => body.includes(marker))) return true;
    await page.waitForTimeout(500);
  }
  return false;
}

/**
 * The newest post on the account's own grid, by its shortcode.
 *
 * The grid is the one piece of evidence that outlives the flow. A toast is
 * gone in seconds and can be missed; a post either is on the profile or it is
 * not. Null means the grid is empty, which is a real answer, not a failure.
 */
export async function newestPostId(page: Page, username: string): Promise<string | null> {
  await page.goto(`${INSTAGRAM_ORIGIN}/${username}/`, { waitUntil: 'domcontentloaded' });
  const href = await page
    .locator('a[href*="/p/"]')
    .first()
    .getAttribute('href', { timeout: 15_000 })
    .catch(() => null);
  return href?.match(/\/p\/([^/]+)/)?.[1] ?? null;
}

/**
 * Whether a post that was not on the grid before this run is on it now.
 *
 * Polled rather than read once, because Instagram takes a moment to put a
 * fresh post on the profile. A false answer means the run must not record the
 * surface -- the next run has to be free to try again.
 */
export async function confirmOnProfile(
  page: Page,
  username: string,
  before: string | null,
  timeoutMs = 90_000
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const newest = await newestPostId(page, username).catch(() => before);
    if (newest && newest !== before) return true;
    await page.waitForTimeout(6_000);
  }
  return false;
}

export type PublishResult = {
  surface: 'feed' | 'story';
  /** False when the flow completed but Instagram never confirmed it. */
  confirmed: boolean;
};

/**
 * One feed post: create → upload → past the crop and filter screens → caption
 * → share.
 */
export async function publishFeedPost(
  session: BrowserSession,
  post: { imagePath: string; caption: string }
): Promise<PublishResult> {
  const { page, cursor, rng } = session;

  await openCreateMenu(session);
  // Newer builds show a submenu; older ones drop straight into the dialog.
  const postItem = await optional(page, SELECTORS.createPost);
  if (postItem) {
    await cursor.click(postItem);
    await idle(page, jitter(rng, 800, 1900));
  }

  await attachFile(session, post.imagePath);
  // Crop, then filters. The square render means the crop screen needs no work.
  await clickNext(session, 2);

  const caption = await firstVisible(page, SELECTORS.caption, 'caption box');
  await idle(page, readingDelay(post.caption, rng));
  await cursor.type(caption, post.caption);
  // A last look over what was written before sharing it.
  await idle(page, jitter(rng, 1800, 4500));

  const share = await firstVisible(page, SELECTORS.share, 'Share');
  await cursor.click(share);

  return { surface: 'feed', confirmed: await confirmPosted(page) };
}

/**
 * One story. Stories carry no caption on the web, which is why the wording is
 * burned into the image instead.
 */
export async function publishStory(
  session: BrowserSession,
  post: { imagePath: string }
): Promise<PublishResult> {
  const { page, cursor, rng } = session;

  await openCreateMenu(session);
  const storyItem = await optional(page, SELECTORS.createStory, 4000);
  if (!storyItem) {
    throw new InstagramFlowError(
      'The Create menu offered no "Historia"/"Story" entry. Posting a story from the web is not ' +
        'available for this account in this session.'
    );
  }
  await cursor.click(storyItem);
  await idle(page, jitter(rng, 900, 2200));

  await attachFile(session, post.imagePath);
  await idle(page, jitter(rng, 1500, 3500));

  const share = await firstVisible(page, SELECTORS.shareStory, 'Add to your story');
  await cursor.click(share);

  return { surface: 'story', confirmed: await confirmPosted(page) };
}
