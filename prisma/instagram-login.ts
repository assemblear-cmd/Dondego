import { writeFileSync } from 'node:fs';

import { chromium } from '@playwright/test';

import { encodeSessionState, type StorageState } from '../src/lib/instagram/session';
import { loadDotEnv } from './load-env';

// Capturing the session the Instagram poster runs on.
//
// Run this once, on a normal machine, on the network the account normally uses.
// It opens a real browser, you sign in by hand — password, 2FA, "this was me",
// whatever Instagram asks — and it saves the resulting browser state.
//
//   npm run instagram:login
//
// The state is a credential: it is the account. It is written to files that
// .gitignore already excludes and never printed, unless you ask for it with
// --print because you are pasting it into a secret.

loadDotEnv();

const args = new Set(process.argv.slice(2));
const shouldPrint = args.has('--print');
const jsonPath = '.instagram-session.json';
const base64Path = '.instagram-session.b64';

/** Long enough for a password manager, a 2FA code and a challenge or two. */
const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;

async function main(): Promise<void> {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'es-CL',
    timezoneId: 'America/Santiago',
  });
  const page = await context.newPage();

  console.log('Opening Instagram. Sign in in the window that just appeared.');
  console.log('This script waits for the login to finish and then closes by itself.\n');
  await page.goto('https://www.instagram.com/accounts/login/', { waitUntil: 'domcontentloaded' });

  const deadline = Date.now() + LOGIN_TIMEOUT_MS;
  let state: StorageState | null = null;
  while (Date.now() < deadline) {
    const cookies = await context.cookies('https://www.instagram.com');
    const signedIn = cookies.some((cookie) => cookie.name === 'sessionid' && cookie.value);
    // The cookie appears a moment before the feed does; wait for the feed too,
    // or the state is captured mid-challenge and will not work tomorrow.
    if (signedIn && !/\/(accounts\/login|challenge)/.test(page.url())) {
      state = (await context.storageState()) as StorageState;
      break;
    }
    await page.waitForTimeout(1000);
  }

  await context.close();
  await browser.close();

  if (!state) {
    console.error('Timed out waiting for the login. Nothing was saved.');
    process.exitCode = 1;
    return;
  }

  const base64 = encodeSessionState(state);
  writeFileSync(jsonPath, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
  writeFileSync(base64Path, `${base64}\n`, { encoding: 'utf8', mode: 0o600 });

  console.log(`\nSaved. Local runs: set INSTAGRAM_SESSION_FILE=${jsonPath}`);
  console.log(
    `Scheduled runs: put the contents of ${base64Path} in the INSTAGRAM_SESSION_STATE secret.`
  );
  console.log('Both files are the account. Do not commit them and do not paste them anywhere else.');
  if (shouldPrint) console.log(`\n${base64}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
