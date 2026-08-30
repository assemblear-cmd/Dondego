'use client';

import Link from 'next/link';
import { LinkButton } from '@/components/ui';
import type { Locale } from '@/i18n/config';
import { HeaderCalendarPicker } from './HeaderCalendarPicker';
import { useSession } from './useSession';

export type HeaderAccountCopy = {
  calendar: string;
  createEvent: string;
  dashboard: string;
  login: string;
  logout: string;
  myEvents: string;
};

// The part of the header that depends on who is reading it.
//
// Everything around it is the same for everyone and is rendered on the server;
// this strip asks the browser instead, so the pages it sits on stay cacheable.
// Until the answer arrives it draws the signed-out arrangement, which is what
// the overwhelming majority of readers get and keep.
export function HeaderAccount({ locale, copy }: { locale: Locale; copy: HeaderAccountCopy }) {
  const user = useSession();
  const admin = user?.role === 'admin';

  return (
    <>
      {/* An admin console has its own date tools; the picker is for readers. */}
      {!admin && (
        <HeaderCalendarPicker className="hidden sm:block" label={copy.calendar} locale={locale} />
      )}
      {user ? (
        <>
          {/* Tickets the visitor bought are a tab inside the console the button
              below opens — "My events" for an organizer, the admin console for
              an admin — so the bar carries one door per person instead of two. */}
          {admin ? (
            <LinkButton href="/admin" variant="primary" size="sm">
              {copy.dashboard}
            </LinkButton>
          ) : (
            <>
              <Link
                href="/organizer/events/new"
                className="hidden text-sm font-medium text-[#1E0A3C] no-underline transition hover:text-coral dark:text-[#F4F2F8] md:inline"
              >
                {copy.createEvent}
              </Link>
              <LinkButton href="/organizer/events" variant="primary" size="sm">
                {copy.myEvents}
              </LinkButton>
            </>
          )}
          <form action="/api/auth/logout" method="post">
            <button
              type="submit"
              data-header-contrast
              className="text-sm font-medium text-[#1E0A3C] transition hover:text-coral dark:text-[#F4F2F8]"
            >
              {copy.logout}
            </button>
          </form>
        </>
      ) : (
        <>
          {/* Signing up is a step inside logging in, so a logged-out visitor
              only ever needs these two doors. */}
          <Link
            href="/organizer/events/new"
            className="hidden text-sm font-medium text-[#1E0A3C] no-underline transition hover:text-coral dark:text-[#F4F2F8] md:inline"
          >
            {copy.createEvent}
          </Link>
          <LinkButton href="/login" variant="primary" size="sm">
            {copy.login}
          </LinkButton>
        </>
      )}
    </>
  );
}
