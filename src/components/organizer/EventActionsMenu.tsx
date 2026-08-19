'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

/**
 * Every way out of the event page behind one button.
 *
 * The console used to open with a row of five or six equal-looking actions
 * that wrapped onto three lines on a phone and pushed the event itself below
 * the fold. They are all "go somewhere else with this event", so they belong
 * in one list: the page opens with the event, and the list unfolds only when
 * the organizer is actually leaving.
 */
export function EventActionsMenu({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string }[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-2 rounded border border-black/10 px-3 py-1.5 text-sm font-semibold text-body transition hover:border-coral hover:text-coral dark:border-white/15"
      >
        {label}
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          className={`transition ${open ? 'rotate-180' : ''}`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute left-0 z-50 mt-2 w-60 overflow-hidden rounded-xl border border-ink/10 bg-card py-1 text-ink shadow-card"
        >
          {items.map((item) => (
            <Link
              key={item.href}
              role="menuitem"
              href={item.href}
              onClick={() => setOpen(false)}
              className="block px-4 py-2.5 text-sm font-semibold text-body no-underline transition hover:bg-surface hover:text-coral"
            >
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
