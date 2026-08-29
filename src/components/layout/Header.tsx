import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';
import { Container, LinkButton } from '@/components/ui';
import { getLocale } from '@/i18n/getLocale';
import { getDictionary } from '@/i18n/config';
import { navSectionTitles } from '@/i18n/homeNav';
import { getBrowseNav } from '@/lib/data/navSections';
import { LanguageMenu } from './LanguageMenu';
import { HeaderCalendarPicker } from './HeaderCalendarPicker';
import { ThemeToggle } from './ThemeToggle';
import { MobileMenu } from './MobileMenu';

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

export async function Header() {
  const user = await getCurrentUser();
  const admin = isAdmin(user);
  const locale = getLocale();
  const t = getDictionary(locale).nav;
  const sections = navSectionTitles(locale);
  // One account door in the drawer, not two: a visitor gets "log in", and a
  // signed-in reader gets the console that "log in" would have led to anyway.
  const mobilePrimary = user
    ? { label: admin ? t.dashboard : t.myEvents, href: admin ? '/admin' : '/organizer/events' }
    : { label: t.login, href: '/login' };
  // A visitor gets the organizer's door as a second, quieter button: the
  // primary one is "log in", and once signed in the primary one is this.
  const mobileSecondary = user ? null : { label: t.myEvents, href: '/organizer/events' };
  // The second block of the mobile drawer. An admin's header carries no
  // calendar controls at all, so it gets no catalogue block either — and skips
  // the listing read that builds one.
  const browse = admin ? null : await getBrowseNav(locale);
  const browseSections = browse
    ? [
        { title: sections.ideas, items: browse.vibes },
        { title: sections.browse, items: browse.categories },
      ]
    : [];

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
              primaryAction={mobilePrimary}
              secondaryAction={mobileSecondary}
              browseSections={browseSections}
              user={user ? { name: user.name, email: user.email } : null}
              logoutLabel={t.logout}
              locale={locale}
              calendarLabel={t.calendar}
              themeCopy={getDictionary(locale).theme}
              showCalendar={!admin}
            />
          </div>

          {/* Nav */}
          <nav className="ml-auto hidden items-center gap-3 sm:flex sm:gap-5">
            {!admin && (
              <HeaderCalendarPicker className="hidden sm:block" label={t.calendar} locale={locale} />
            )}
            {user ? (
              <>
                {/* Tickets the visitor bought are a tab inside the console the
                    button below opens — "My events" for an organizer, the
                    admin console for an admin — so the bar carries one door
                    per person instead of two. */}
                {admin ? (
                  <LinkButton href="/admin" variant="primary" size="sm">
                    {t.dashboard}
                  </LinkButton>
                ) : (
                  <>
                    <Link
                      href="/organizer/events/new"
                      className="hidden text-sm font-medium text-[#1E0A3C] no-underline transition hover:text-coral dark:text-[#F4F2F8] md:inline"
                    >
                      {t.createEvent}
                    </Link>
                    <LinkButton href="/organizer/events" variant="primary" size="sm">
                      {t.myEvents}
                    </LinkButton>
                  </>
                )}
                <form action="/api/auth/logout" method="post">
                  <button
                    type="submit"
                    data-header-contrast
                    className="text-sm font-medium text-[#1E0A3C] transition hover:text-coral dark:text-[#F4F2F8]"
                  >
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
                  className="hidden text-sm font-medium text-[#1E0A3C] no-underline transition hover:text-coral dark:text-[#F4F2F8] md:inline"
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
