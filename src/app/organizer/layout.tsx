import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { PATHNAME_HEADER } from '@/lib/request-path';
import { Container } from '@/components/ui';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  return { title: getDictionary(getLocale()).organizer.nav.metaTitle };
}

export default async function OrganizerLayout({ children }: { children: React.ReactNode }) {
  const t = getDictionary(getLocale()).organizer.nav;
  const nav = [
    { href: '/organizer', label: t.dashboard },
    { href: '/organizer/events', label: t.events },
    { href: '/organizer/scanner', label: t.scanner },
    { href: '/organizer/payouts', label: t.payouts },
  ];
  const user = await getCurrentUser();
  if (!user) {
    // Back to the exact page they clicked through to, so "Create event" while
    // logged out costs one login and not a second round of navigation.
    const target = headers().get(PATHNAME_HEADER) || '/organizer';
    redirect(`/login?redirect=${encodeURIComponent(target)}`);
  }

  const hasEvents =
    (await prisma.event.count({ where: { organizerId: user.id } })) > 0;

  return (
    <Container className="py-8">
      {hasEvents && (
        <nav className="mb-8 flex flex-wrap items-center gap-2 border-b border-black/10 pb-4 dark:border-white/10">
          <span className="mr-2 text-sm font-extrabold uppercase tracking-wide text-coral">
            {t.section}
          </span>
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded px-3 py-1.5 text-sm font-semibold text-body no-underline transition hover:bg-black/5 hover:text-ink dark:hover:bg-white/10"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      )}
      {children}
    </Container>
  );
}
