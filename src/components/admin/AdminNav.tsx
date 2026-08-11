'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import { scrollStrip, scrollStripItem } from '@/components/ui';

export type AdminNavItem = { href: string; label: string };

/**
 * Admin sub-tabs. The open one is set in bold (and given a tinted pill) so the
 * current section is readable at a glance — the row is otherwise ten links of
 * identical weight.
 *
 * Ten links also means four wrapped rows on a phone, which is not how the app
 * shows a section list, so the row scrolls sideways below `sm` instead. The
 * chips are the same ones the organizer console draws: an admin and an
 * organizer move between sections the same way on both consoles.
 */
export function AdminNav({ items }: { items: AdminNavItem[] }) {
  const pathname = usePathname();

  return (
    <nav className="mb-6 border-b border-black/10 pb-3 dark:border-white/10 sm:mb-8 sm:pb-4">
      <div className={scrollStrip}>
        <span
          className={clsx(
            scrollStripItem,
            'mr-1 text-sm font-extrabold uppercase tracking-wide text-coral sm:mr-2'
          )}
        >
          Admin
        </span>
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
                scrollStripItem,
                'rounded px-3 py-2 text-sm no-underline transition sm:py-1.5',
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
    </nav>
  );
}
