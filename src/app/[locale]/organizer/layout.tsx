import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { PATHNAME_HEADER } from '@/lib/request-path';
import { Container } from '@/components/ui';
import { OrganizerMenu } from '@/components/organizer/OrganizerMenu';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: getOrganizerCopy(await getLocale()).nav.metaTitle };
}

export default async function OrganizerLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const t = getOrganizerCopy(await getLocale());
  const pathname = (await headers()).get(PATHNAME_HEADER) || '/organizer';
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

  // One event's pages carry the app's own chrome — back arrow, event title,
  // settings and the four event tabs — so the console header would be a second
  // navigation bar stacked on top of it.
  const insideEventConsole =
    /^\/organizer\/events\/[^/]+/.test(pathname) && !pathname.startsWith('/organizer/events/new');

  return (
    <Container className="py-4 sm:py-8">
      {!insideEventConsole && (
        <div className="mb-5 flex items-center justify-between gap-3 sm:mb-6">
          <p className="text-sm font-extrabold uppercase tracking-wide text-coral">
            {t.nav.section}
          </p>
          <OrganizerMenu
            label={t.nav.menu}
            pathname={pathname}
            items={nav.map((item) => ({
              ...item,
              active:
                item.href === '/organizer'
                  ? pathname === '/organizer'
                  : pathname.startsWith(item.href),
            }))}
          />
        </div>
      )}
      {children}
    </Container>
  );
}
