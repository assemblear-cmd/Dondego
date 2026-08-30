import Link from 'next/link';
import { Container } from '@/components/ui';
import { getDictionary, type Locale } from '@/i18n/config';
import { LanguageMenu } from './LanguageMenu';
import { ThemeToggle } from './ThemeToggle';
import { MobileMenu } from './MobileMenu';
import { HeaderAccount } from './HeaderAccount';

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.2-3.2" />
    </svg>
  );
}

// The locale arrives from the route segment rather than from a cookie, and who
// is signed in is asked for by `HeaderAccount` in the browser. Between them the
// header reads no per-visitor state during the render, which is what lets the
// public pages underneath it be generated once and served from the edge.
export function Header({ locale }: { locale: Locale }) {
  const t = getDictionary(locale).nav;
  const mobileMenuItems = [
    { label: t.myEvents, href: '/organizer/events' },
    { label: t.createEvent, href: '/organizer/events/new' },
    { label: t.contactUs, href: 'mailto:admin@dondego.cl' },
  ];

  return (
    <header id="top" className="sticky top-0 z-40 border-b border-ink/15 bg-card text-ink">
      <Container>
        <div className="flex h-16 items-center gap-3 sm:gap-4">
          {/* Logo */}
          <Link
            href="/"
            data-header-contrast
            className="hidden shrink-0 text-xl font-extrabold text-[#1E0A3C] no-underline dark:text-[#F4F2F8] sm:block"
          >
            Donde<span className="text-coral">GO</span>
          </Link>

          {/* Inline pill search (desktop) — plain GET form, navigates to /events */}
          <form
            action="/events"
            method="get"
            className="hidden h-11 max-w-xl flex-1 items-center rounded-full border border-[#D8D0E5] bg-[#F8F7FA] pl-4 pr-1.5 shadow-sm focus-within:border-coral lg:flex"
          >
            <SearchIcon className="text-[#6F7287]" />
            <input
              name="query"
              type="text"
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              className="min-w-0 flex-1 bg-transparent px-3 text-sm text-[#39364F] placeholder:text-[#6F7287] focus:outline-none"
            />
            <button
              type="submit"
              aria-label={t.searchAria}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-coral text-white transition hover:bg-coral-dark"
            >
              <SearchIcon />
            </button>
          </form>

          <div className="flex min-w-0 flex-1 items-center gap-2 sm:hidden">
            <Link
              href="/"
              data-header-contrast
              className="shrink-0 text-lg font-extrabold leading-none text-ink no-underline"
            >
              Donde<span className="text-coral">GO</span>
            </Link>
            <form
              action="/events"
              method="get"
              className="flex h-10 min-w-0 flex-1 items-center rounded-full border border-ink/15 bg-surface px-2.5 text-ink shadow-sm transition focus-within:border-coral"
            >
              <SearchIcon className="h-5 w-5 shrink-0 text-muted" />
              <input
                name="query"
                type="text"
                placeholder={t.mobileSearchPlaceholder}
                aria-label={t.mobileSearchPlaceholder}
                className="min-w-0 flex-1 bg-transparent px-1.5 text-sm font-semibold lowercase text-ink placeholder:text-muted focus:outline-none"
              />
            </form>
            <MobileMenu
              label={t.menu}
              items={mobileMenuItems}
              logoutLabel={t.logout}
              locale={locale}
              calendarLabel={t.calendar}
              languageLabel={t.language}
              loginLabel={t.login}
            />
          </div>

          {/* Nav */}
          <nav className="ml-auto hidden items-center gap-3 sm:flex sm:gap-5">
            <HeaderAccount
              locale={locale}
              copy={{
                calendar: t.calendar,
                createEvent: t.createEvent,
                dashboard: t.dashboard,
                login: t.login,
                logout: t.logout,
                myEvents: t.myEvents,
              }}
            />

            <ThemeToggle copy={getDictionary(locale).theme} />
            <LanguageMenu current={locale} />
          </nav>
        </div>
      </Container>
    </header>
  );
}
