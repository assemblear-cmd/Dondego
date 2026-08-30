import { renderToStaticMarkup } from 'react-dom/server';
import { scrollStrip } from '@/components/ui';

// What a phone gets out of the two consoles. The Android app is the reference:
// section chips ride one swipeable line, and a list row never pushes the page
// wider than the screen. Both are class-level contracts, so a static render is
// enough to hold them.
const db = vi.hoisted(() => ({
  eventCount: vi.fn(),
  eventFindMany: vi.fn(),
  pathname: { current: '/organizer/events' },
}));

vi.mock('next/headers', () => ({
  headers: () => new Headers({ 'x-pathname': db.pathname.current }),
  cookies: () => ({ get: () => undefined }),
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/admin/events' }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    event: { count: db.eventCount, findMany: db.eventFindMany },
    promotionOrderItem: { count: vi.fn(async () => 0) },
    payoutRequest: { count: vi.fn(async () => 0) },
    eventDeletionRequest: { count: vi.fn(async () => 0) },
    ticketScan: { findMany: vi.fn(async () => []) },
  },
}));
vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => ({ id: 'usr-1', email: 'admin@dondego.test', role: 'admin' })),
}));

import OrganizerLayout from '@/app/[locale]/organizer/layout';
import AdminDashboardPage from '@/app/[locale]/admin/page';
import { AdminNav } from '@/components/admin/AdminNav';
import { ConsoleTabs } from '@/components/organizer/ConsoleTabs';

// The one class that makes the row scroll instead of wrap; both navs share it.
const STRIP_MARKER = scrollStrip.split(' ')[0];

describe('console section tabs on a phone', () => {
  it('puts every admin section behind one Menu button instead of a row of links', () => {
    const html = renderToStaticMarkup(
      <AdminNav
        items={[
          { href: '/admin', label: 'Dashboard' },
          { href: '/admin/events', label: 'Events' },
        ]}
      />
    );

    // Twelve equal-weight links wrapped to four lines on a phone. Now the bar
    // renders one control and the sections only exist inside the open panel.
    expect(html).toContain('Menu');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('/admin/events');
  });

  it('gives the event tabs the same row', () => {
    const html = renderToStaticMarkup(
      <ConsoleTabs
        tabs={[
          { href: '/organizer/events/evt-1', label: 'Overview', active: true },
          { href: '/organizer/events/evt-1/tickets', label: 'Tickets', active: false },
        ]}
      />
    );

    expect(html).toContain(STRIP_MARKER);
    expect(html).toContain('overflow-x-auto');
  });

  it('hides the organizer sections behind one button instead of a chip row', async () => {
    db.eventCount.mockResolvedValue(3);
    const html = renderToStaticMarkup(await OrganizerLayout({ children: null }));

    // One button, every section still reachable from the markup underneath it.
    expect(html.match(/<summary/g)).toHaveLength(1);
    expect(html).toContain('Menú del organizador');
    expect(html).toContain('/organizer/scanner');
    expect(html).not.toContain('overflow-x-auto');
  });
});

describe('the admin dashboard event columns', () => {
  it('lets a long row title shrink instead of widening the page', async () => {
    db.eventFindMany.mockResolvedValue([
      {
        id: 'evt_1',
        title: 'A title long enough to set the width of a grid column all by itself',
        status: 'PUBLISHED',
        startsAt: new Date('2026-09-14T23:00:00.000Z'),
        organizer: { email: 'organizer@example.com' },
      },
    ]);

    const html = renderToStaticMarkup(await AdminDashboardPage());

    // A grid item defaults to min-width:auto, and the row title is nowrap
    // (truncate), so a column without min-w-0 takes the title's full width and
    // the whole page scrolls sideways on a phone. Every column on the page is
    // a grid item, so every one of them needs it.
    const sections = html.match(/<section/g) ?? [];
    const shrinkable = html.match(/<section class="min-w-0"/g) ?? [];
    expect(sections.length).toBeGreaterThan(0);
    expect(shrinkable.length).toBe(sections.length);
    expect(html).toContain('min-w-0 flex-1');
  });
});
