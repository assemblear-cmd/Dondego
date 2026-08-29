'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import type { Locale } from '@/i18n/config';
import { HeaderCalendarPicker } from './HeaderCalendarPicker';
import { LanguageMenu } from './LanguageMenu';

type MenuItem = { label: string; href: string; count?: number };

/** A labelled block of catalogue links: the ideas list, then the categories. */
export type MenuSection = { title: string; items: MenuItem[] };

function MenuIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="pb-2 pt-6 text-xs font-bold uppercase tracking-widest text-muted">{children}</h2>
  );
}

// The drawer is split in two: what the reader controls (language, the calendar,
// their account) and what the catalogue offers. Before this it was one
// undifferentiated column, where "Iniciar sesión" and "Teatro" read as the same
// kind of thing.
export function MobileMenu({
  label,
  items,
  browseSections = [],
  accountTitle,
  user,
  logoutLabel,
  locale,
  calendarLabel,
  languageLabel,
  showCalendar = true,
}: {
  label: string;
  items: MenuItem[];
  browseSections?: MenuSection[];
  accountTitle: string;
  user: { name: string; email: string } | null;
  logoutLabel: string;
  locale: Locale;
  calendarLabel: string;
  languageLabel: string;
  showCalendar?: boolean;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  const close = () => detailsRef.current?.removeAttribute('open');

  // Also close after navigation triggered outside the list (browser history,
  // redirects, etc.) so the drawer can never linger over the new page.
  useEffect(close, [pathname]);

  return (
    <details ref={detailsRef} className="relative">
      <summary
        aria-label={label}
        className="grid h-10 w-10 cursor-pointer list-none place-items-center rounded-full text-ink transition hover:text-coral [&::-webkit-details-marker]:hidden"
      >
        <MenuIcon />
      </summary>
      <div className="fixed left-0 right-0 top-16 z-50 max-h-[calc(100dvh-4rem)] min-h-[calc(100dvh-4rem)] overflow-y-auto bg-card text-ink shadow-2xl">
        <nav aria-label="Mobile menu" className="px-6 pb-12 pt-2">
          <SectionHeading>{accountTitle}</SectionHeading>
          {user && (
            <div className="border-b border-ink/15 pb-5">
              <p className="font-semibold text-ink">{user.name}</p>
              <p className="mt-1 break-all text-sm text-muted">{user.email}</p>
            </div>
          )}
          <LanguageMenu
            current={locale}
            label={languageLabel}
            buttonClassName="flex w-full items-center gap-3 border-b border-ink/15 py-5 text-left text-lg font-medium lowercase tracking-tight text-ink transition hover:bg-ink hover:px-4 hover:text-card"
          />
          {showCalendar && (
            <HeaderCalendarPicker
              label={calendarLabel}
              locale={locale}
              showLabel
              buttonClassName="flex w-full items-center gap-3 border-b border-ink/15 py-5 text-left text-lg font-medium lowercase tracking-tight text-ink transition hover:bg-ink hover:px-4 hover:text-card"
            />
          )}
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={close}
              className="block border-b border-ink/15 py-5 text-lg font-medium lowercase tracking-tight text-ink no-underline transition hover:bg-ink hover:px-4 hover:text-card"
            >
              {item.label}
            </Link>
          ))}
          {user && (
            <form action="/api/auth/logout" method="post">
              <button type="submit" className="w-full border-b border-ink/15 py-5 text-left text-lg font-medium lowercase tracking-tight text-ink transition hover:bg-ink hover:px-4 hover:text-card">
                {logoutLabel}
              </button>
            </form>
          )}

          {/* Two columns and a smaller row: the catalogue block is thirty-odd
              links, and at the size of the rows above it the account block
              would be pushed off the top of a phone screen. */}
          {browseSections
            .filter((section) => section.items.length > 0)
            .map((section) => (
              <div key={section.title}>
                <SectionHeading>{section.title}</SectionHeading>
                <ul className="m-0 grid list-none grid-cols-2 gap-x-3 p-0">
                  {section.items.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={close}
                        className="flex items-baseline justify-between gap-1 border-b border-ink/10 py-3 text-base font-medium lowercase tracking-tight text-ink no-underline transition hover:text-coral"
                      >
                        <span className="truncate">{item.label}</span>
                        {item.count !== undefined && (
                          <span className="text-sm text-muted">{item.count}</span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
        </nav>
      </div>
    </details>
  );
}
