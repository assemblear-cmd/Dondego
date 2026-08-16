'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';

export type AdminNavItem = { href: string; label: string };
export type AdminNavStat = { label: string; value: string };

function MenuIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

/**
 * Every admin section behind one button.
 *
 * The row used to be twelve links of identical weight, which is four wrapped
 * lines on a phone and a wall of equal-looking words on a desktop — an admin
 * reads all of it to find the one section they came for. Collapsed into a menu,
 * the bar carries only two things: where you are, and the way to somewhere
 * else. The money totals ride along at the foot of the panel; they are numbers
 * an admin checks, not a queue they work, so they no longer take a slab of the
 * dashboard.
 */
export function AdminNav({ items, money = [] }: { items: AdminNavItem[]; money?: AdminNavStat[] }) {
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  // `/admin` is only current on its own page; every other tab also owns its
  // nested routes (e.g. /admin/events/<id>).
  const isCurrent = (href: string) =>
    href === '/admin' ? pathname === '/admin' : pathname === href || pathname.startsWith(`${href}/`);

  const current = items.find((item) => isCurrent(item.href));

  // Following a link inside the panel would otherwise leave it hanging open
  // over the new page, so the route itself closes it.
  useEffect(() => setOpen(false), [pathname]);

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

  return (
    <nav className="mb-6 border-b border-black/10 pb-3 dark:border-white/10 sm:mb-8 sm:pb-4">
      <div className="flex items-center gap-3">
        <Link
          href="/admin"
          className="shrink-0 text-sm font-extrabold uppercase tracking-wide text-coral no-underline"
        >
          Admin
        </Link>
        {current && current.href !== '/admin' && (
          <>
            <span aria-hidden className="shrink-0 text-sm text-muted">
              /
            </span>
            <span className="min-w-0 truncate text-sm font-semibold text-ink">{current.label}</span>
          </>
        )}

        <div ref={ref} className="relative ml-auto shrink-0">
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-haspopup="menu"
            aria-expanded={open}
            className={clsx(
              'flex items-center gap-2 rounded border px-3 py-2 text-sm font-semibold transition sm:py-1.5',
              open
                ? 'border-coral text-coral'
                : 'border-black/15 text-ink hover:border-coral hover:text-coral dark:border-white/20'
            )}
          >
            <MenuIcon />
            Menu
          </button>

          {open && (
            // Right-anchored and capped against the viewport so the panel never
            // hangs off the edge of a phone.
            <div
              role="menu"
              className="absolute right-0 z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-ink/10 bg-card p-2 shadow-card"
            >
              <div className="grid grid-cols-2 gap-1">
                {items.map((item) => {
                  const active = isCurrent(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      role="menuitem"
                      aria-current={active ? 'page' : undefined}
                      className={clsx(
                        'truncate rounded-lg px-3 py-2 text-sm no-underline transition',
                        active
                          ? 'bg-black/5 font-extrabold text-ink dark:bg-white/10'
                          : 'font-semibold text-body hover:bg-black/5 hover:text-ink dark:hover:bg-white/10'
                      )}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>

              {money.length > 0 && (
                <div className="mt-2 border-t border-black/5 pt-2 dark:border-white/10">
                  <p className="px-3 pb-1 text-xs font-bold uppercase tracking-wide text-muted">
                    Money
                  </p>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 px-3 pb-1">
                    {money.map((stat) => (
                      <div key={stat.label} className="min-w-0">
                        <dt className="truncate text-xs text-muted">{stat.label}</dt>
                        <dd className="truncate text-sm font-bold text-ink">{stat.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
