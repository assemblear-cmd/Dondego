'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import type { Locale } from '@/i18n/config';
import { HeaderCalendarPicker } from './HeaderCalendarPicker';
import { useSession } from './useSession';
import { LanguageMenu } from './LanguageMenu';

type MenuItem = { label: string; href: string };

function MenuIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  );
}

export function MobileMenu({
  label,
  items,
  logoutLabel,
  locale,
  calendarLabel,
  languageLabel,
  loginLabel,
}: {
  label: string;
  items: MenuItem[];
  logoutLabel: string;
  locale: Locale;
  calendarLabel: string;
  languageLabel: string;
  /** Prepended to the list while nobody is signed in. */
  loginLabel: string;
}) {
  // Asked for in the browser rather than handed down from the server: the
  // header lives in the root layout, and a cookie read there would make every
  // page dynamic. `useSession` shares one request with the desktop nav.
  const user = useSession();
  // An admin console carries its own date tools, so the picker is for readers.
  const showCalendar = user?.role !== 'admin';
  const entries = user ? items : [{ label: loginLabel, href: '/login' }, ...items];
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
      <div className="fixed left-0 right-0 top-16 z-50 min-h-[calc(100dvh-4rem)] bg-card text-ink shadow-2xl">
        <nav aria-label="Mobile menu" className="px-6 py-8">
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
          {entries.map((item) => (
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
        </nav>
      </div>
    </details>
  );
}
