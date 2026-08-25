import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { HumanCursor, createRng, idle, jitter, type Rng } from '@/lib/instagram/human';
import { isSessionExpired, type InstagramSession } from '@/lib/instagram/session';

// The browser the post is made in.
//
// Two things decide whether this works at all. The first is that the context
// is the one the account already logged in from — same viewport class, same
// locale, same timezone, restored cookies. The second is that it does not
// announce itself: a default Playwright launch sets `navigator.webdriver`,
// ships no plugin list and reports a bare headless user agent, and Instagram
// reads all three.
//
// The honest limit of this file: it makes an automated browser look ordinary,
// it does not make it undetectable, and nothing here defeats a challenge that
// Instagram decides to raise. When one is raised the run stops and says so.

export const INSTAGRAM_ORIGIN = 'https://www.instagram.com';

/** Chrome on macOS, which is what the account was most likely logged in from. */
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/131.0.0.0 Safari/537.36';

/** Desktop sizes to vary between runs. All are ordinary laptop windows. */
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1512, height: 945 },
  { width: 1366, height: 768 },
  { width: 1680, height: 1050 },
];

export class InstagramSessionExpiredError extends Error {}

/**
 * Undoing the tells a controlled Chromium leaves. Each of these is something a
 * real Chrome has and an automated one does not.
 */
const MASK_AUTOMATION = `
  Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  Object.defineProperty(navigator, 'languages', { get: () => ['es-CL', 'es', 'en'] });
  Object.defineProperty(navigator, 'plugins', {
    get: () => [1, 2, 3, 4, 5].map((i) => ({ name: 'Chrome PDF Plugin ' + i })),
  });
  window.chrome = window.chrome || { runtime: {} };
  const query = window.navigator.permissions.query.bind(window.navigator.permissions);
  window.navigator.permissions.query = (parameters) =>
    parameters.name === 'notifications'
      ? Promise.resolve({ state: Notification.permission })
      : query(parameters);
`;

export type BrowserSession = {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  cursor: HumanCursor;
  rng: Rng;
  close(): Promise<void>;
};

export type OpenOptions = {
  session: InstagramSession;
  /**
   * Headless is the easiest signal of all to read, so the scheduled run uses a
   * real headed browser under Xvfb and this stays off unless asked for.
   */
  headless?: boolean;
  seed?: number;
  slowMo?: number;
  now?: Date;
};

export async function openInstagram(options: OpenOptions): Promise<BrowserSession> {
  const { session } = options;
  if (isSessionExpired(session, options.now)) {
    throw new InstagramSessionExpiredError(
      `The saved Instagram session expired on ${session.expiresAt?.toISOString()}. ` +
        'Capture a new one with `npm run instagram:login`.'
    );
  }

  const rng = createRng(options.seed);
  const viewport = VIEWPORTS[Math.floor(rng() * VIEWPORTS.length)];

  const browser = await chromium.launch({
    headless: options.headless ?? false,
    slowMo: options.slowMo,
    args: [
      // The single most-read automation flag.
      '--disable-blink-features=AutomationControlled',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      `--window-size=${viewport.width},${viewport.height}`,
    ],
  });

  const context = await browser.newContext({
    storageState: session.storageState,
    viewport,
    userAgent: USER_AGENT,
    locale: 'es-CL',
    timezoneId: 'America/Santiago',
    deviceScaleFactor: 2,
    colorScheme: 'light',
    // The account is in Santiago; a browser claiming otherwise is a mismatch
    // against everything Instagram already knows about it.
    geolocation: { latitude: -33.4489, longitude: -70.6693 },
    permissions: [],
  });
  await context.addInitScript(MASK_AUTOMATION);

  const page = await context.newPage();
  const cursor = new HumanCursor(page, rng, { x: jitter(rng, 20, 200), y: jitter(rng, 20, 200) });

  return {
    browser,
    context,
    page,
    cursor,
    rng,
    async close() {
      await context.close().catch(() => undefined);
      await browser.close().catch(() => undefined);
    },
  };
}

/**
 * A plain browser with no session in it, for rendering the cards alone. Kept
 * separate so `--render-only` needs no credentials at all: you can look at
 * what the run would post without holding the account.
 */
export async function openRenderBrowser(headless = true): Promise<{
  context: BrowserContext;
  close(): Promise<void>;
}> {
  const browser = await chromium.launch({
    headless,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const context = await browser.newContext({ deviceScaleFactor: 1 });
  return {
    context,
    async close() {
      await context.close().catch(() => undefined);
      await browser.close().catch(() => undefined);
    },
  };
}

/** Text Instagram shows when it wants the person, not the session, to answer. */
const CHALLENGE_MARKERS = [
  /confirma que eres tú/i,
  /confirm it.s you/i,
  /suspicious login/i,
  /inicio de sesión sospechoso/i,
  /we detected an unusual login/i,
  /introduce el código de seguridad/i,
  /enter the security code/i,
];

export class InstagramChallengeError extends Error {}

/**
 * Opens the feed and confirms the session is still a session. A run that finds
 * the login page or a challenge stops here rather than half-posting.
 */
export async function landOnFeed(browserSession: BrowserSession, username: string): Promise<void> {
  const { page, rng, cursor } = browserSession;

  await page.goto(INSTAGRAM_ORIGIN, { waitUntil: 'domcontentloaded' });
  // Somebody opening Instagram looks at it before doing anything.
  await idle(page, jitter(rng, 1800, 4200));
  await cursor.wander();

  const url = page.url();
  if (/\/accounts\/login/.test(url)) {
    throw new InstagramSessionExpiredError(
      'Instagram redirected to the login page: the saved session is no longer valid. ' +
        'Capture a new one with `npm run instagram:login`.'
    );
  }
  if (/\/challenge/.test(url)) {
    throw new InstagramChallengeError(
      'Instagram raised a login challenge. Open the account in a normal browser, clear it by ' +
        'hand, then capture the session again.'
    );
  }

  const body = (await page.locator('body').innerText().catch(() => '')) ?? '';
  for (const marker of CHALLENGE_MARKERS) {
    if (marker.test(body)) {
      throw new InstagramChallengeError(
        'Instagram is asking the account holder to confirm the login. Nothing was posted.'
      );
    }
  }

  // The profile link in the nav is the cheapest proof of *which* account this is.
  const profileLink = page.locator(`a[href="/${username}/"]`).first();
  if ((await profileLink.count()) === 0) {
    throw new InstagramSessionExpiredError(
      `Signed in, but not as @${username} — the saved session belongs to another account.`
    );
  }
}
