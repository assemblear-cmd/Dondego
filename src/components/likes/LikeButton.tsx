'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import clsx from 'clsx';

export type LikeTarget = {
  /** Like target in mobile wire-id form: "event_<id>" | "show_<id>". */
  targetKey: string;
  liked: boolean;
  signedIn: boolean;
  locale?: string;
};

type LikeButtonProps = LikeTarget & {
  /**
   * "overlay" is the poster tone: a white heart sitting on artwork (or on the
   * tile's bottom scrim). "ink" is for plain page backgrounds.
   */
  tone?: 'overlay' | 'ink';
  /** Positioning only — colour comes from `tone` and the liked state. */
  className?: string;
  iconSize?: number;
};

const LABELS: Record<string, { save: string; saved: string }> = {
  es: { save: 'Guardar', saved: 'Quitar de guardados' },
  en: { save: 'Save', saved: 'Remove from saved' },
};

/**
 * The heart. Transparent outline until it is liked, then filled coral — the
 * one accent the rest of the site already spends on things a reader acts on.
 *
 * Likes are account-scoped, so an anonymous visitor is sent to /login and
 * bounced back to the page they were reading. Toggling is optimistic and
 * reverts if the write fails; a successful write refreshes the route so
 * server-rendered hearts elsewhere (and the Saved list) agree with it.
 */
export function LikeButton({
  targetKey,
  liked: initialLiked,
  signedIn,
  locale = 'es',
  tone = 'overlay',
  className,
  iconSize = 20,
}: LikeButtonProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [liked, setLiked] = useState(initialLiked);
  const [busy, setBusy] = useState(false);

  async function toggle(event: React.MouseEvent<HTMLButtonElement>) {
    // On surfaces where the heart sits inside a card-wide link, the click must
    // save rather than open the event.
    event.preventDefault();
    event.stopPropagation();

    if (!signedIn) {
      router.push(`/login?redirect=${encodeURIComponent(pathname)}`);
      return;
    }
    if (busy) return;

    const next = !liked;
    setLiked(next);
    setBusy(true);
    try {
      const res = await fetch('/api/v1/me/likes', {
        method: next ? 'POST' : 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: targetKey }),
      });
      if (!res.ok) throw new Error(`Like toggle failed: ${res.status}`);
      router.refresh();
    } catch {
      setLiked(!next);
    } finally {
      setBusy(false);
    }
  }

  const labels = LABELS[locale] ?? LABELS.es;
  const label = liked ? labels.saved : labels.save;

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={liked}
      aria-label={label}
      title={label}
      className={clsx(
        // p-2 keeps the tap target near 36px on a phone; the icon itself would
        // be a 20px target, which is not one.
        'inline-flex shrink-0 items-center justify-center rounded-full p-2 transition',
        'hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-coral',
        liked
          ? 'text-coral'
          : tone === 'overlay'
            ? 'text-white/80 hover:text-white'
            : 'text-muted hover:text-coral dark:text-white/70 dark:hover:text-coral',
        className
      )}
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill={liked ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        className={clsx(tone === 'overlay' && 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)]')}
      >
        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
      </svg>
    </button>
  );
}
