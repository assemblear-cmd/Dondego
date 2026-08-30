import { renderToStaticMarkup } from 'react-dom/server';

// The organizer shell is a Server Component reading the request path, the
// session and one Prisma count, so those three are all that need standing in.
const db = vi.hoisted(() => ({
  eventCount: vi.fn(),
  pathname: { current: '/organizer/events' },
}));

// No locale cookie, so the shell renders in the default language (Spanish).
vi.mock('next/headers', () => ({
  headers: () => new Headers({ 'x-pathname': db.pathname.current }),
  cookies: () => ({ get: () => undefined }),
}));
vi.mock('@/lib/prisma', () => ({
  prisma: { event: { count: db.eventCount } },
}));
vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => ({ id: 'usr-1', email: 'buyer@example.com', role: 'user' })),
}));

import OrganizerLayout from '@/app/[locale]/organizer/layout';

async function renderNav(eventCount: number, pathname = '/organizer/events') {
  db.eventCount.mockResolvedValue(eventCount);
  db.pathname.current = pathname;
  return renderToStaticMarkup(await OrganizerLayout({ children: null }));
}

// The section caption labels the menu button for everyone now, so only the
// organizer-only destinations tell the two shells apart.
const ORGANIZER_ONLY = ['/organizer/scanner', '/organizer/payouts'];

describe('the My events shell', () => {
  it('keeps the tickets tab for someone who has never run an event', async () => {
    const html = await renderNav(0);

    expect(html).toContain('/organizer/tickets');
    expect(html).toContain('Mis entradas');
    // Nothing to organize yet, so the organizer tabs stay away.
    for (const label of ORGANIZER_ONLY) expect(html).not.toContain(label);
  });

  it('puts the tickets tab alongside the organizer tabs', async () => {
    const html = await renderNav(3);

    for (const label of ORGANIZER_ONLY) expect(html).toContain(label);
    expect(html).toContain('/organizer/tickets');
  });

  it('offers the organization page whether or not there are events yet', async () => {
    // Creating the page is how someone becomes an organizer, so the tab cannot
    // sit behind already having an event.
    for (const eventCount of [0, 3]) {
      const html = await renderNav(eventCount);
      expect(html).toContain('/organizer/organization');
      expect(html).toContain('Mis organizaciones');
    }
  });

  it('puts the organization tab straight after the events tab', async () => {
    const html = await renderNav(3);

    expect(html.indexOf('/organizer/events')).toBeLessThan(html.indexOf('/organizer/organization'));
    expect(html.indexOf('/organizer/organization')).toBeLessThan(html.indexOf('/organizer/scanner'));
  });

  it('marks the open tab', async () => {
    const html = await renderNav(0, '/organizer/tickets');

    expect(html).toContain('aria-current="page"');
  });
});
