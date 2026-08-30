'use client';

import { useEffect, useState } from 'react';
import type { SessionUser } from '@/lib/auth';

// Who is signed in, asked for from the browser instead of read off the cookie
// during the render.
//
// The header sits in the root layout, so a single `cookies()` call inside it
// used to make every page in the app dynamic — including the listings, which
// are the same HTML for everyone and are now generated once and served from the
// edge. Moving the question to the client is what buys that: the page is
// public, and only this strip of it is personal.
//
// The request is shared. Two components ask (the desktop nav and the mobile
// menu) and a promise kept at module scope means one round trip, reused for the
// life of the tab.
let inFlight: Promise<SessionUser | null> | null = null;

function loadSession(): Promise<SessionUser | null> {
  inFlight ??= fetch('/api/auth/me', { credentials: 'same-origin' })
    .then((res) => (res.ok ? res.json() : null))
    .then((body) => (body?.user as SessionUser | undefined) ?? null)
    .catch(() => null);
  return inFlight;
}

/** Forgets the cached answer, for when a sign-out changes it. */
export function clearSessionCache(): void {
  inFlight = null;
}

/**
 * `undefined` while the answer is still on its way — distinct from `null`,
 * which is a settled "nobody". Callers render the signed-out arrangement for
 * both, so a reader who never signs in sees no flicker at all.
 */
export function useSession(): SessionUser | null | undefined {
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    loadSession().then((value) => {
      if (alive) setUser(value);
    });
    return () => {
      alive = false;
    };
  }, []);

  return user;
}
