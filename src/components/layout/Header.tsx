import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';
import { Container, LinkButton } from '@/components/ui';
import { getLocale } from '@/i18n/getLocale';
import { getDictionary } from '@/i18n/config';
import { LanguageMenu } from './LanguageMenu';
import { HeaderCalendarPicker } from './HeaderCalendarPicker';
import { ThemeToggle } from './ThemeToggle';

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

function MenuIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  );
}

export async function Header() {
  const user = await getCurrentUser();
  const locale = getLocale();
  const t = getDictionary(locale).nav;
  const mobileMenuItems = [
    { label: t.login, href: '/login' },
    { label: t.myEvents, href: '/organizer/events' },
    { label: t.createEvent, href: '/organizer/events/new' },
    { label: t.calendar, href: '/calendario' },
    { label: t.contactUs, href: 'mailto:admin@dondego.cl' },
  ];

  return (
    <header id="top" className="sticky top-0 z-40 border-b border-neutral-800 bg-neutral-950 text-white sm:border-[#E7E2EF] sm:bg-white sm:text-[#1E0A3C]">
      <Container>
        <div className="flex h-16 items-center gap-3 sm:gap-4">
          {/* Logo */}
          <Link href="/" className="hidden shrink-0 text-xl font-extrabold text-[#1E0A3C] no-underline sm:block">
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
            <Link href="/" className="shrink-0 text-lg font-extrabold leading-none text-white no-underline">
              Donde<span className="text-coral">GO</span>
            </Link>
            <form
              action="/events"
              method="get"
              className="flex h-10 min-w-0 flex-1 items-center rounded-full border border-white/15 bg-white/10 px-2.5 text-white shadow-sm transition focus-within:border-coral"
            >
              <SearchIcon className="h-5 w-5 shrink-0 text-white/75" />
              <input
                name="query"
                type="text"
                placeholder={t.mobileSearchPlaceholder}
                aria-label={t.mobileSearchPlaceholder}
                className="min-w-0 flex-1 bg-transparent px-1.5 text-sm font-semibold lowercase text-white placeholder:text-white/75 focus:outline-none"
              />
            </form>
            <LanguageMenu
              current={locale}
              buttonClassName="flex shrink-0 items-center gap-1 text-sm font-semibold text-white no-underline hover:text-coral"
            />
            <HeaderCalendarPicker
              className="block sm:hidden"
              label={t.calendar}
              locale={locale}
              buttonClassName="grid h-10 w-10 shrink-0 place-items-center rounded-full text-white transition hover:text-coral"
            />
            <details className="relative">
              <summary
                aria-label={t.menu}
                className="grid h-10 w-10 cursor-pointer list-none place-items-center rounded-full text-white transition hover:text-coral [&::-webkit-details-marker]:hidden"
              >
                <MenuIcon />
              </summary>
              <div className="fixed left-0 right-0 top-16 z-50 min-h-[calc(100dvh-4rem)] bg-white text-black shadow-2xl">
                <nav aria-label="Mobile menu" className="px-6 py-8">
                  {mobileMenuItems.map((it) => (
                    <Link
                      key={it.href}
                      href={it.href}
                      className="block border-b border-black/15 py-5 text-lg font-medium lowercase tracking-tight text-black no-underline transition hover:bg-black hover:px-4 hover:text-white"
                    >
                      {it.label}
                    </Link>
                  ))}
                </nav>
              </div>
            </details>
          </div>

          {/* Nav */}
          <nav className="ml-auto hidden items-center gap-3 sm:flex sm:gap-5">
            <HeaderCalendarPicker className="hidden sm:block" label={t.calendar} locale={locale} />
            {user ? (
              <>
                {/* Tickets the visitor bought live in the account, not in the
                    organizer console — every logged-in user gets the door,
                    admins included, because admins buy tickets too. */}
                <Link
                  href="/account/tickets"
                  className="text-sm font-medium text-[#39364F] no-underline hover:text-coral"
                >
                  {t.myTickets}
                </Link>
                {isAdmin(user) ? (
                  <LinkButton href="/admin" variant="primary" size="sm">
                    Dashboard
                  </LinkButton>
                ) : (
                  <>
                    <Link
                      href="/organizer/events/new"
                      className="hidden text-sm font-medium text-[#39364F] no-underline hover:text-coral md:inline"
                    >
                      {t.createEvent}
                    </Link>
                    <LinkButton href="/organizer/events" variant="primary" size="sm">
                      {t.myEvents}
                    </LinkButton>
                  </>
                )}
                <form action="/api/auth/logout" method="post">
                  <button type="submit" className="text-sm font-medium text-[#1E0A3C] hover:text-coral">
                    {t.logout}
                  </button>
                </form>
              </>
            ) : (
              <>
                {/* Signing up is a step inside logging in, so a logged-out
                    visitor only ever needs these two doors. */}
                <Link
                  href="/organizer/events/new"
                  className="hidden text-sm font-medium text-[#39364F] no-underline hover:text-coral md:inline"
                >
                  {t.createEvent}
                </Link>
                <LinkButton href="/login" variant="primary" size="sm">
                  {t.login}
                </LinkButton>
              </>
            )}

            <ThemeToggle copy={getDictionary(locale).theme} />
            <LanguageMenu current={locale} />
          </nav>
        </div>
      </Container>
    </header>
  );
}
