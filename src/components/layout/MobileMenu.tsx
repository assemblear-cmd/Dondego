'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import type { Dictionary, Locale } from '@/i18n/config';
import { HeaderCalendarPicker } from './HeaderCalendarPicker';
import { LanguageMenu } from './LanguageMenu';
import { useSession } from './useSession';
import { ThemeToggle } from './ThemeToggle';

type MenuItem = { label: string; href: string };

/** A labelled block of catalogue links: the ideas list, then the categories. */
export type MenuSection = { title: string; items: MenuItem[] };

// The three settings at the top are icons only — a flag, a calendar, a moon —
// so the whole strip costs one row instead of three, and the ideas start above
// the fold. They are 36px rather than the usual 40 because the row also has to
// hold the two account doors: on a 360px phone the five controls have 312px
// between the drawer's margins, and at 40px they would not fit.
const ICON_BUTTON =
  'grid h-9 w-9 shrink-0 place-items-center rounded-full border border-ink/15 bg-ink/5 text-ink transition hover:border-coral hover:text-coral';

// The doors carry a smaller label and thinner padding than a button elsewhere
// on the site, for the same reason: they share their row with three icons.
const DOOR =
  'min-w-0 truncate rounded-full px-2 py-2 text-xs font-semibold lowercase tracking-tight no-underline transition';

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
// the catalogue, which is what the drawer is mostly for. Everything that is not
// a way into the catalogue or into the reader's own account has been taken out
// of it — the strip used to carry create-event and contact-us rows that pushed
// the ideas off a phone screen.
export function MobileMenu({
  label,
  accountCopy,
  browseSections = [],
  logoutLabel,
  logoutEverywhereLabel,
  locale,
  calendarLabel,
  themeCopy,
}: {
  label: string;
  /** Labels for the account doors; which one is shown depends on the session. */
  accountCopy: { login: string; myEvents: string; dashboard: string };
  browseSections?: MenuSection[];
  logoutLabel: string;
  /** Ends every session the account has, on every device (src/lib/auth.ts). */
  logoutEverywhereLabel: string;
  locale: Locale;
  calendarLabel: string;
  themeCopy: Dictionary['theme'];
}) {
  // Who is signed in is asked for from the browser: the header sits in the root
  // layout, and a cookie read there would make every page in the app dynamic.
  const user = useSession();
  const admin = user?.role === 'admin';
  // One account door in the drawer, not two: a visitor gets "log in", and a
  // signed-in reader gets the console that "log in" would have led to anyway.
  const primaryAction: MenuItem = user
    ? {
        label: admin ? accountCopy.dashboard : accountCopy.myEvents,
        href: admin ? '/admin' : '/organizer/events',
      }
    : { label: accountCopy.login, href: '/login' };
  // A visitor gets the organizer's door as a second, quieter button: the
  // primary one is "log in", and once signed in the primary one is this.
  const secondaryAction: MenuItem | null = user
    ? null
    : { label: accountCopy.myEvents, href: '/organizer/events' };
  // An admin's header carries no calendar controls, and no catalogue block.
  const showCalendar = !admin;
  const sections = admin ? [] : browseSections;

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
          {/* One row for all five controls: the three settings on the left, the
              account doors flush right, so the strip spans the same margins as
              the catalogue below it. Nothing wraps — the row is sized to the
              narrowest phone, and a label that still would not fit is cut with
              an ellipsis rather than pushed past the margin. */}
          <div className="flex items-center gap-1.5 border-b border-ink/15 pb-3">
            <LanguageMenu current={locale} buttonClassName={ICON_BUTTON} align="start" />
            {showCalendar && (
              <HeaderCalendarPicker
                label={calendarLabel}
                locale={locale}
                buttonClassName={ICON_BUTTON}
              />
            )}
            <ThemeToggle copy={themeCopy} className={ICON_BUTTON} />
            <div className="ml-auto flex min-w-0 items-center gap-1.5">
              {secondaryAction && (
                <Link
                  href={secondaryAction.href}
                  onClick={close}
                  className={`${DOOR} border border-ink/40 text-ink hover:border-coral hover:text-coral`}
                >
                  {secondaryAction.label}
                </Link>
              )}
              <Link
                href={primaryAction.href}
                onClick={close}
                className={`${DOOR} bg-coral text-white hover:bg-coral-dark`}
              >
                {primaryAction.label}
              </Link>
            </div>
          </div>

          {/* Signing out is the one account chore left in the drawer, so it
              rides in a thin row of its own beside the reader's name. */}
          {user && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-ink/15 py-2.5 text-sm font-medium lowercase tracking-tight text-muted">
              <form action="/api/auth/logout" method="post" className="contents">
                <button type="submit" className="text-muted transition hover:text-coral">
                  {logoutLabel}
                </button>
              </form>
              <form action="/api/auth/logout-all" method="post" className="contents">
                <button type="submit" className="text-muted transition hover:text-coral">
                  {logoutEverywhereLabel}
                </button>
              </form>
              <span className="ml-auto min-w-0 truncate text-xs normal-case text-muted/80">
                {user.name} · {user.email}
              </span>
            </div>
          )}

          {/* Two columns and a smaller row: the catalogue block is thirty-odd
              links, and at the size of a settings row it would run off the
              bottom of a phone screen. The tallies are gone — they made every
              row a two-part line to read where a name is enough. */}
          {sections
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
                        className="block truncate border-b border-ink/10 py-3 text-sm font-light uppercase tracking-wide text-ink no-underline transition hover:text-coral"
                      >
                        {item.label}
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
