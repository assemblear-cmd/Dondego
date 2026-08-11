import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { PATHNAME_HEADER } from '@/lib/request-path';
import { Container } from '@/components/ui';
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

  const organizerNav = [
    { href: '/organizer', label: t.nav.dashboard },
    { href: '/organizer/events', label: t.nav.events },
    { href: '/organizer/scanner', label: t.nav.scanner },
    { href: '/organizer/payouts', label: t.nav.payouts },
  ];
  const ticketsNav = { href: '/organizer/tickets', label: t.nav.myTickets };

  // Anyone who gets here may have bought a ticket, so that tab is always up;
  // the organizer tools appear once there is an event to run, which keeps a
  // plain buyer's page down to the one tab they need.
  const nav = hasEvents ? [...organizerNav, ticketsNav] : [ticketsNav];

  return (
    <Container className="py-8">
      <nav className="mb-8 flex flex-wrap items-center gap-2 border-b border-black/10 pb-4 dark:border-white/10">
        {hasEvents && (
          <span className="mr-2 text-sm font-extrabold uppercase tracking-wide text-coral">
            {t.nav.section}
          </span>
        )}
        {nav.map((item) => {
          const active =
            item.href === '/organizer' ? pathname === '/organizer' : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`rounded px-3 py-1.5 text-sm font-semibold no-underline transition hover:bg-black/5 hover:text-ink dark:hover:bg-white/10 ${
                active ? 'bg-black/5 text-ink dark:bg-white/10' : 'text-body'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
      {children}
    </Container>
  );
}
