import { renderToStaticMarkup } from 'react-dom/server';
import { fireEvent, render, screen } from '@testing-library/react';

// Where the platform's money figures live. They used to be a folded panel on
// the dashboard; they are reference numbers rather than work an admin does, so
// they moved into the Menu and the dashboard keeps only the queues and lists.
const db = vi.hoisted(() => ({
  eventCount: vi.fn(async () => 0),
  eventFindMany: vi.fn(async () => []),
  promoCount: vi.fn(async () => 0),
  payoutCount: vi.fn(async () => 0),
  deletionCount: vi.fn(async () => 0),
  scanFindMany: vi.fn(async () => []),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    event: { count: db.eventCount, findMany: db.eventFindMany },
    promotionOrderItem: { count: db.promoCount },
    payoutRequest: { count: db.payoutCount },
    eventDeletionRequest: { count: db.deletionCount },
    ticketScan: { findMany: db.scanFindMany },
  },
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/admin' }));
// The page asks for an admin before it reads anything (src/lib/admin/guard.ts).
// That check has tests of its own, so here it simply lets the render through.
vi.mock('@/lib/admin/guard', () => ({
  requireAdminPage: vi.fn(async () => ({ id: 'admin_1', role: 'admin' })),
}));

import AdminDashboardPage from '@/app/[locale]/admin/page';
import { AdminNav } from '@/components/admin/AdminNav';

const MONEY = [
  { label: 'Gross ticket sales', value: '$500.000' },
  { label: 'Platform commission', value: '$50.000' },
  { label: 'Organizer payable', value: '$450.000' },
  { label: 'Held in payout requests', value: '$40.000' },
];

const NAV = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/events', label: 'Events' },
  { href: '/admin/payouts', label: 'Payouts' },
];

describe('money on the admin dashboard', () => {
  it('no longer renders the totals or the panel that held them', async () => {
    const html = renderToStaticMarkup(await AdminDashboardPage());

    expect(html).not.toContain('<details');
    for (const stat of MONEY) expect(html).not.toContain(stat.label);
  });

  it('keeps the review queues, including the new deletion queue', async () => {
    const html = renderToStaticMarkup(await AdminDashboardPage());

    expect(html).toContain('Event submissions awaiting review');
    expect(html).toContain('Payout requests awaiting review');
    expect(html).toContain('Deletion requests awaiting review');
  });
});

describe('money in the admin menu', () => {
  it('stays out of sight until the menu is opened', () => {
    render(<AdminNav items={NAV} money={MONEY} />);

    // The bar itself is one button: no section links, no figures on screen.
    expect(screen.queryByRole('menuitem', { name: 'Events' })).toBeNull();
    expect(screen.queryByText('Gross ticket sales')).toBeNull();
    expect(screen.getByRole('button', { name: /menu/i })).toHaveAttribute('aria-expanded', 'false');
  });

  it('reveals every section and all four totals once it is', () => {
    render(<AdminNav items={NAV} money={MONEY} />);

    fireEvent.click(screen.getByRole('button', { name: /menu/i }));

    for (const item of NAV) {
      expect(screen.getByRole('menuitem', { name: item.label })).toHaveAttribute('href', item.href);
    }
    for (const stat of MONEY) {
      expect(screen.getByText(stat.label)).toBeTruthy();
      expect(screen.getByText(stat.value)).toBeTruthy();
    }
  });
});
