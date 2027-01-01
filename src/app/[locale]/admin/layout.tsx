import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getCurrentUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';
import { Card, Container } from '@/components/ui';
import { adminMoneySummary } from '@/lib/admin/money';
import { AdminNav } from '@/components/admin/AdminNav';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin' };

const NAV = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/analytics', label: 'Analytics' },
  { href: '/admin/events', label: 'Events' },
  { href: '/admin/organizations', label: 'Organizations' },
  { href: '/admin/sources', label: 'Sources' },
  { href: '/admin/promotions', label: 'Promotions' },
  { href: '/admin/stories', label: 'Stories' },
  { href: '/admin/payouts', label: 'Payouts' },
  { href: '/admin/deletion-requests', label: 'Deletions' },
  { href: '/admin/finance', label: 'Finance' },
  { href: '/admin/pricing', label: 'Pricing' },
  { href: '/admin/tickets', label: 'Tickets' },
  { href: '/admin/scans', label: 'Scans' },
  { href: '/admin/scanner', label: 'Scanner' },
  // Admins buy tickets like anyone else, and the header no longer carries a
  // link to that list, so this is their way in. "Tickets" above is every
  // ticket on the platform; this one is only theirs, which is why it points
  // at the same page organizers use.
  { href: '/organizer/tickets', label: 'My tickets' },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login?redirect=/admin');

  if (!isAdmin(user)) {
    return (
      <Container className="py-16 max-w-lg text-center">
        <Card className="p-8 space-y-3">
          <h1 className="text-2xl font-bold text-ink">Admin access required</h1>
          <p className="text-body">This section is restricted to DondeGO administrators.</p>
        </Card>
      </Container>
    );
  }

  // The money totals hang off the Menu rather than the dashboard, so they are
  // read here — the layout is the one place that renders the menu.
  const money = await adminMoneySummary();

  return (
    <Container className="py-6 sm:py-8">
      <AdminNav items={NAV} money={money} />
      {children}
    </Container>
  );
}
