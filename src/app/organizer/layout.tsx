import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { PATHNAME_HEADER } from '@/lib/request-path';
import { Container, scrollStrip, scrollStripItem } from '@/components/ui';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  return { title: getOrganizerCopy(getLocale()).nav.metaTitle };
}

export default async function OrganizerLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const t = getOrganizerCopy(getLocale());
  const pathname = headers().get(PATHNAME_HEADER) || '/organizer';
  if (!user) {
    // Back to the exact page they clicked through to, so "Create event" while
    // logged out costs one login and not a second round of navigation.
    redirect(`/login?redirect=${encodeURIComponent(pathname)}`);
  }

  const hasEvents =
    (await prisma.event.count({ where: { organizerId: user.id } })) > 0;

  const organizationNav = { href: '/organizer/organization', label: t.nav.organization };
  const organizerNav = [
    { href: '/organizer', label: t.nav.dashboard },
    { href: '/organizer/events', label: t.nav.events },
    // Sits right after Events: the organization page is what those events get
    // published under, so the two belong next to each other in the strip.
    organizationNav,
    { href: '/organizer/scanner', label: t.nav.scanner },
    { href: '/organizer/payouts', label: t.nav.payouts },
  ];
  const ticketsNav = { href: '/organizer/tickets', label: t.nav.myTickets };

  // Anyone who gets here may have bought a ticket, so that tab is always up;
  // the organizer tools appear once there is an event to run, which keeps a
  // plain buyer's page short. Organization stays visible either way — creating
  // that page is how someone becomes an organizer in the first place, so it
  // cannot sit behind already having an event.
  const nav = hasEvents ? [...organizerNav, ticketsNav] : [organizationNav, ticketsNav];

  return (
    <Container className="py-6 sm:py-8">
      {/* One swipeable line on a phone, the wrapping row on wider screens —
          the same tab row the admin console draws. */}
      <nav className="mb-6 border-b border-black/10 pb-3 dark:border-white/10 sm:mb-8 sm:pb-4">
        <div className={scrollStrip}>
          {hasEvents && (
            <span
              className={`${scrollStripItem} mr-1 text-sm font-extrabold uppercase tracking-wide text-coral sm:mr-2`}
            >
              {t.nav.section}
            </span>
          )}
          {nav.map((item) => {
            const active =
              item.href === '/organizer'
                ? pathname === '/organizer'
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`${scrollStripItem} rounded px-3 py-2 text-sm font-semibold no-underline transition hover:bg-black/5 hover:text-ink dark:hover:bg-white/10 sm:py-1.5 ${
                  active ? 'bg-black/5 text-ink dark:bg-white/10' : 'text-body'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
      {children}
    </Container>
  );
}
