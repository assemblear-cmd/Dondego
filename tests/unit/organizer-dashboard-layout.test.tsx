import { renderToStaticMarkup } from 'react-dom/server';

const db = vi.hoisted(() => ({
  eventFindMany: vi.fn(async () => []),
  ticketCount: vi.fn()
    .mockResolvedValueOnce(5)
    .mockResolvedValueOnce(2),
}));

vi.mock('next/headers', () => ({
  cookies: () => ({ get: () => ({ value: 'en' }) }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => ({ id: 'usr-1' })),
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    event: { findMany: db.eventFindMany },
    ticket: { count: db.ticketCount },
  },
}));

import OrganizerDashboardPage from '@/app/organizer/page';

describe('organizer dashboard layout', () => {
  it('puts events first, then actions and stats, without a duplicate Your events button', async () => {
    const html = renderToStaticMarkup(await OrganizerDashboardPage());

    const events = html.indexOf('Your events');
    const scanner = html.indexOf('Open scanner');
    const stats = html.indexOf('Tickets sold');

    expect(events).toBeGreaterThan(-1);
    expect(scanner).toBeGreaterThan(events);
    expect(stats).toBeGreaterThan(scanner);
    expect(html.match(/Your events/g)).toHaveLength(1);
  });
});
