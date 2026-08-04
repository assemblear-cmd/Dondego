'use client';

import { useEffect } from 'react';

// Minimal typing for the Screen Wake Lock API (not in the TS dom lib here).
type WakeLockSentinel = { release: () => Promise<void>; released: boolean };
type WakeLockNavigator = Navigator & {
  wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinel> };
};

/**
 * Holds the screen awake while a ticket QR is displayed.
 *
 * A phone that locks itself while its owner is queuing is the most common
 * reason a door scan takes three attempts. The lock is dropped as soon as the
 * QR leaves the screen, and re-acquired if the tab is backgrounded and
 * returns — browsers release it automatically on visibility change.
 *
 * Renders nothing; unsupported browsers simply keep their normal behaviour.
 */
export function TicketScreenAwake() {
  useEffect(() => {
    const wakeLock = (navigator as WakeLockNavigator).wakeLock;
    if (!wakeLock) return;

    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        sentinel = await wakeLock.request('screen');
        if (cancelled) void sentinel.release();
      } catch {
        // Denied (battery saver, no user activation) — nothing to recover.
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && (!sentinel || sentinel.released)) {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (sentinel && !sentinel.released) void sentinel.release();
    };
  }, []);

  return null;
}
