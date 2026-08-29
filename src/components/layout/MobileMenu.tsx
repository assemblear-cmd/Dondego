'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import type { Dictionary, Locale } from '@/i18n/config';
import { HeaderCalendarPicker } from './HeaderCalendarPicker';
import { LanguageMenu } from './LanguageMenu';
import { ThemeToggle } from './ThemeToggle';

type MenuItem = { label: string; href: string; count?: number };

/** A labelled block of catalogue links: the ideas list, then the categories. */
export type MenuSection = { title: string; items: MenuItem[] };

// The three settings at the top are icons only — a flag, a calendar, a moon —
// so the whole strip costs one row instead of three, and the ideas start above
// the fold.
const ICON_BUTTON =
  'grid h-10 w-10 shrink-0 place-items-center rounded-full border border-ink/15 bg-ink/5 text-ink transition hover:border-coral hover:text-coral';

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
    <h2 className="pb-2 pt-4 text-xs font-bold uppercase tracking-widest text-muted">{children}</h2>
  );
}

// The drawer is split in two: a compact strip of the reader's own controls, and
// the catalogue, which is what the drawer is mostly for. Before this the strip
// was a column of full-height rows — language, calendar, log in, my events,
// create event, contact us — and it pushed the ideas off a phone screen.
export function MobileMenu({
  label,
  primaryAction,
  items,
  browseSections = [],
  user,
  logoutLabel,
  locale,
  calendarLabel,
  themeCopy,
  showCalendar = true,
}: {
  label: string;
  /** The one account door: "log in" for a visitor, "my events" once signed in. */
  primaryAction: MenuItem;
  items: MenuItem[];
  browseSections?: MenuSection[];
  user: { name: string; email: string } | null;
  logoutLabel: string;
  locale: Locale;
  calendarLabel: string;
  themeCopy: Dictionary['theme'];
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
        <nav aria-label="Mobile menu" className="px-6 pb-12 pt-3">
          <div className="flex items-center gap-2 border-b border-ink/15 pb-3">
            <LanguageMenu current={locale} buttonClassName={ICON_BUTTON} align="start" />
            {showCalendar && (
              <HeaderCalendarPicker
                label={calendarLabel}
                locale={locale}
                buttonClassName={ICON_BUTTON}
              />
            )}
            <ThemeToggle copy={themeCopy} className={ICON_BUTTON} />
            <Link
              href={primaryAction.href}
              onClick={close}
              className="ml-auto rounded-full bg-coral px-4 py-2.5 text-sm font-semibold lowercase tracking-tight text-white no-underline transition hover:bg-coral-dark"
            >
              {primaryAction.label}
            </Link>
          </div>

          {/* Everything else an account can do is a footnote beside the
              catalogue, so it rides in one small wrapped row. */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-ink/15 py-2.5 text-sm font-medium lowercase tracking-tight text-muted">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={close}
                className="text-muted no-underline transition hover:text-coral"
              >
                {item.label}
              </Link>
            ))}
            {user && (
              <form action="/api/auth/logout" method="post" className="contents">
                <button type="submit" className="text-muted transition hover:text-coral">
                  {logoutLabel}
                </button>
              </form>
            )}
            {user && (
              <span className="ml-auto min-w-0 truncate text-xs normal-case text-muted/80">
                {user.name} · {user.email}
              </span>
            )}
          </div>

          {/* Two columns and a smaller row: the catalogue block is thirty-odd
              links, and at the size of a settings row it would run off the
              bottom of a phone screen. */}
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
