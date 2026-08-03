'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import type { Locale } from '@/i18n/config';

export type CategoryMenuItem = {
  href: string;
  label: string;
  count: number;
};

// Two words, kept next to the component that says them rather than in the page
// dictionary — the same arrangement HeaderCalendarPicker uses for its own.
const COPY: Record<Locale, { more: string; all: string }> = {
  es: { more: 'Más', all: 'Todas las categorías' },
  en: { more: 'More', all: 'All categories' },
};

export function CategoryMoreMenu({ items, locale }: { items: CategoryMenuItem[]; locale: Locale }) {
  const copy = COPY[locale] ?? COPY.es;
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;

    function onDocClick(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
        className="whitespace-nowrap border-l border-[#D8D0E5] px-3 text-[#1E0A3C] hover:text-coral sm:border-white/15 sm:text-white/90 sm:hover:text-white"
      >
        {copy.more}
        <span aria-hidden className="ml-1 font-normal opacity-60">
          ▾
        </span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label={copy.all}
          className="absolute right-0 z-50 mt-2 max-h-[70vh] w-[min(92vw,22rem)] overflow-y-auto rounded-xl border border-black/10 bg-white p-2 text-[#1E0A3C] shadow-[0_18px_50px_rgba(30,10,60,0.22)] dark:border-white/10 dark:bg-neutral-950 dark:text-white"
        >
          <ul className="m-0 grid list-none grid-cols-2 gap-1 p-0">
            {items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className={clsx(
                    'flex items-baseline justify-between gap-2 rounded-lg px-3 py-2 text-sm font-bold uppercase tracking-wide no-underline',
                    'text-[#1E0A3C] hover:bg-[#F8F7FA] hover:text-coral dark:text-white dark:hover:bg-white/10'
                  )}
                >
                  <span className="truncate">{item.label}</span>
                  <span className="font-normal opacity-60">{item.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
