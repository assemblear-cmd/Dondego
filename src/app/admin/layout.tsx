import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getCurrentUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';
import { Card, Container } from '@/components/ui';
import { AdminNav } from '@/components/admin/AdminNav';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  return { title: getDictionary(getLocale()).admin.nav.metaTitle };
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const t = getDictionary(getLocale()).admin.nav;
  const nav = [
    { href: '/admin', label: t.dashboard },
    { href: '/admin/events', label: t.events },
    { href: '/admin/sources', label: t.sources },
    { href: '/admin/promotions', label: t.promotions },
    { href: '/admin/payouts', label: t.payouts },
    { href: '/admin/finance', label: t.finance },
    { href: '/admin/pricing', label: t.pricing },
    { href: '/admin/tickets', label: t.tickets },
    { href: '/admin/scans', label: t.scans },
    { href: '/admin/scanner', label: t.scanner },
  ];
  const user = await getCurrentUser();
  if (!user) redirect('/login?redirect=/admin');

  if (!isAdmin(user)) {
    return (
      <Container className="py-16 max-w-lg text-center">
        <Card className="p-8 space-y-3">
          <h1 className="text-2xl font-bold text-ink">{t.deniedTitle}</h1>
          <p className="text-body">{t.deniedBody}</p>
        </Card>
      </Container>
    );
  }

  return (
    <Container className="py-8">
      <AdminNav items={nav} label={t.section} />
      {children}
    </Container>
  );
}
