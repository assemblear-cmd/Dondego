'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';

export type AdminNavItem = { href: string; label: string };

/**
 * Admin sub-tabs. The open one is set in bold (and given a tinted pill) so the
 * current section is readable at a glance — the row is otherwise ten links of
 * identical weight.
 */
export function AdminNav({ items, label }: { items: AdminNavItem[]; label: string }) {
  const pathname = usePathname();

  return (
    <nav className="mb-8 flex flex-wrap items-center gap-2 border-b border-black/10 pb-4 dark:border-white/10">
      <span className="mr-2 text-sm font-extrabold uppercase tracking-wide text-coral">{label}</span>
      {items.map((item) => {
        // `/admin` is only current on its own page; every other tab also owns
        // its nested routes (e.g. /admin/events/<id>).
        const active =
          item.href === '/admin'
            ? pathname === '/admin'
            : pathname === item.href || pathname.startsWith(`${item.href}/`);

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={clsx(
              'rounded px-3 py-1.5 text-sm no-underline transition',
              active
                ? 'bg-black/5 font-extrabold text-ink dark:bg-white/10'
                : 'font-semibold text-body hover:bg-black/5 hover:text-ink dark:hover:bg-white/10'
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
