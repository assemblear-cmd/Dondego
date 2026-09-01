'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import clsx from 'clsx';
import type { Locale } from '@/i18n/config';

export type CategoryMenuItem = {
  href: string;
  label: string;
  /** Absent when the collection behind the link is counted per reader. */
  count?: number;
};

/** One labelled block inside the panel: the idea list, then the categories. */
export type CategoryMenuGroup = {
  title: string;
  items: CategoryMenuItem[];
};

// Two words, kept next to the component that says them rather than in the page
// dictionary — the same arrangement HeaderCalendarPicker uses for its own.
const COPY: Record<Locale, { more: string; all: string }> = {
  es: { more: 'Más', all: 'Categorías e ideas para salir' },
  en: { more: 'More', all: 'Categories and ideas for going out' },
};

/** Where the open panel hangs, in page coordinates. */
type Anchor = { top: number; right: number };

/** The homepage strip's own look; a listing strip passes its own instead. */
const DEFAULT_BUTTON_CLASS =
  'whitespace-nowrap border-l border-[#D8D0E5] px-3 text-[#1E0A3C] hover:text-coral sm:border-white/15 sm:text-white/90 sm:hover:text-white';

export function CategoryMoreMenu({
  buttonClassName = DEFAULT_BUTTON_CLASS,
  groups,
  locale,
}: {
  buttonClassName?: string;
  groups: CategoryMenuGroup[];
  locale: Locale;
}) {
  const copy = COPY[locale] ?? COPY.es;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // The strip this button sits in clips its own overflow — it has to, or the
  // categories that do not fit would spill past the viewport. A panel
  // positioned inside that strip is clipped along with them, which is why the
  // menu opened and nothing appeared. It hangs off <body> instead, measured
  // from the button. Non-null means open.
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  useEffect(() => {
    if (!anchor) return;

    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target)) return;
      // The panel is no longer a descendant of this component's DOM, so it has
      // to be asked separately — otherwise the first click inside it closes the
      // menu out from under the link the reader was aiming at.
      if (panelRef.current?.contains(target)) return;
      setAnchor(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setAnchor(null);
    }
    // A resize moves the button out from under the panel. Re-measuring on every
    // frame of a drag is not worth it for a menu one click from reopening.
    function onResize() {
      setAnchor(null);
    }

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [anchor]);

  const filled = groups.filter((group) => group.items.length > 0);
  if (filled.length === 0) return null;

  function toggle() {
    if (anchor) {
      setAnchor(null);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    setAnchor({
      top: rect.bottom + window.scrollY + 8,
      // Measured from the right edge of the page rather than the left, so the
      // panel keeps its corner under the button and opens inwards.
      right: document.documentElement.clientWidth - rect.right,
    });
  }

  return (
    <div className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={!!anchor}
        aria-haspopup="menu"
        onClick={toggle}
        className={buttonClassName}
      >
        {copy.more}
        <span aria-hidden className="ml-1 font-normal opacity-60">
          ▾
        </span>
      </button>

      {anchor &&
        createPortal(
          <div
            ref={panelRef}
            role="menu"
            aria-label={copy.all}
            style={{ top: anchor.top, right: anchor.right }}
            className="absolute z-50 max-h-[70vh] w-[min(94vw,30rem)] overflow-y-auto rounded-xl border border-black/10 bg-white p-2 text-[#1E0A3C] shadow-[0_18px_50px_rgba(30,10,60,0.22)] dark:border-white/10 dark:bg-neutral-950 dark:text-white"
          >
            {filled.map((group) => (
              <section key={group.title} className="mb-2 last:mb-0">
                <h2 className="px-3 pb-1 pt-2 text-[0.6875rem] font-bold uppercase tracking-widest opacity-50">
                  {group.title}
                </h2>
                <ul className="m-0 grid list-none grid-cols-2 gap-1 p-0">
                  {group.items.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        role="menuitem"
                        onClick={() => setAnchor(null)}
                        className={clsx(
                          'flex items-baseline justify-between gap-2 rounded-lg px-3 py-2 text-sm font-bold uppercase no-underline',
                          'text-[#1E0A3C] hover:bg-[#F8F7FA] hover:text-coral dark:text-white dark:hover:bg-white/10'
                        )}
                      >
                        <span className="truncate">{item.label}</span>
                        {item.count !== undefined && (
                          <span className="font-normal opacity-60">{item.count}</span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}
