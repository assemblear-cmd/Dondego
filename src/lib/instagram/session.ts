// The logged-in session the poster borrows.
//
// Instagram has no posting API for a personal account, and driving its login
// form from a datacentre IP is what actually gets an account challenged or
// disabled. So the poster never logs in: a person signs in once by hand
// (`npm run instagram:login`), and what is carried forward is the browser
// state that login produced.
//
// That state is a credential — the cookies in it are the account. It is
// handled the way the Telegram token is: read from the environment, never
// logged, never put into an error message.

import { readFileSync } from 'node:fs';

export class InstagramConfigError extends Error {}

export type StorageCookie = {
  name: string;
  value: string;
  domain: string;
  path: string;
  /** Unix seconds; -1 for a session cookie. */
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'Strict' | 'Lax' | 'None';
};

/** Playwright's `storageState` shape, restated so this module owns its input. */
export type StorageState = {
  cookies: StorageCookie[];
  origins: { origin: string; localStorage: { name: string; value: string }[] }[];
};

export type InstagramSession = {
  storageState: StorageState;
  /** Handle without the "@", used to verify the state belongs to the account. */
  username: string;
  /** When the login cookie stops working, if it says. */
  expiresAt: Date | null;
};

/** The cookie that *is* the login. Without it the state is worthless. */
const SESSION_COOKIE = 'sessionid';

function parseState(raw: string, origin: string): StorageState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // The parse error can quote the payload, which is the cookie jar.
    throw new InstagramConfigError(`${origin} is not valid JSON`);
  }

  const state = parsed as Partial<StorageState>;
  if (!Array.isArray(state.cookies)) {
    throw new InstagramConfigError(`${origin} has no "cookies" array — it is not a session state`);
  }
  return { cookies: state.cookies, origins: Array.isArray(state.origins) ? state.origins : [] };
}

/** Accepts the base64 a secret holds, or the raw JSON a file holds. */
export function decodeSessionState(value: string, origin: string): StorageState {
  const trimmed = value.trim();
  if (trimmed.startsWith('{')) return parseState(trimmed, origin);
  try {
    return parseState(Buffer.from(trimmed, 'base64').toString('utf8'), origin);
  } catch (error) {
    if (error instanceof InstagramConfigError) throw error;
    throw new InstagramConfigError(`${origin} is neither JSON nor base64-encoded JSON`);
  }
}

/** Single-line base64, which is the only shape a CI secret reliably survives. */
export function encodeSessionState(state: StorageState): string {
  return Buffer.from(JSON.stringify(state), 'utf8').toString('base64');
}

function sessionCookie(state: StorageState): StorageCookie | null {
  return (
    state.cookies.find(
      (cookie) => cookie.name === SESSION_COOKIE && cookie.domain.includes('instagram.com')
    ) ?? null
  );
}

/** Expiry of the login cookie, or null when it is a session cookie. */
export function sessionExpiry(state: StorageState): Date | null {
  const cookie = sessionCookie(state);
  if (!cookie || !cookie.expires || cookie.expires < 0) return null;
  return new Date(cookie.expires * 1000);
}

/** Loose on purpose: `process.env` satisfies it, and so does a test fixture. */
export type SessionEnv = Record<string, string | undefined>;

export function readInstagramSession(
  env: SessionEnv = process.env,
  readFile: (path: string) => string = (path) => readFileSync(path, 'utf8')
): InstagramSession {
  const username = env.INSTAGRAM_USERNAME?.trim().replace(/^@/, '');
  if (!username) {
    throw new InstagramConfigError(
      'INSTAGRAM_USERNAME is not set. It names the account the saved session must belong to.'
    );
  }

  const inline = env.INSTAGRAM_SESSION_STATE?.trim();
  const file = env.INSTAGRAM_SESSION_FILE?.trim();
  if (!inline && !file) {
    throw new InstagramConfigError(
      'No Instagram session. Capture one with `npm run instagram:login` and put it in ' +
        'INSTAGRAM_SESSION_STATE (base64) or point INSTAGRAM_SESSION_FILE at the file.'
    );
  }

  let state: StorageState;
  if (inline) {
    state = decodeSessionState(inline, 'INSTAGRAM_SESSION_STATE');
  } else {
    let raw: string;
    try {
      raw = readFile(file as string);
    } catch {
      throw new InstagramConfigError(`INSTAGRAM_SESSION_FILE could not be read: ${file}`);
    }
    state = decodeSessionState(raw, 'INSTAGRAM_SESSION_FILE');
  }

  if (!sessionCookie(state)) {
    throw new InstagramConfigError(
      `The saved session has no "${SESSION_COOKIE}" cookie for instagram.com — it was captured ` +
        'before the login completed. Capture it again.'
    );
  }

  return { storageState: state, username, expiresAt: sessionExpiry(state) };
}

/**
 * Whether the saved login is past its date. Checked before opening a browser,
 * so an expired session is a clear message rather than a confusing redirect to
 * the login page halfway through a post.
 */
export function isSessionExpired(session: InstagramSession, now: Date = new Date()): boolean {
  return session.expiresAt !== null && session.expiresAt.getTime() <= now.getTime();
}
