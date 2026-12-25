import { renderToStaticMarkup } from 'react-dom/server';

// Both admin pages are Server Components that read Prisma directly, so the
// database is the only thing that needs standing in for.
const { findMany, findUnique, orderFindMany, deletionFindFirst } = vi.hoisted(() => ({
  findMany: vi.fn(),
  findUnique: vi.fn(),
  // The detail page also lists this event's paid orders and checks whether the
  // organizer has an open deletion request against it.
  orderFindMany: vi.fn(async () => []),
  deletionFindFirst: vi.fn(async () => null),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    event: { findMany, findUnique },
    order: { findMany: orderFindMany },
    eventDeletionRequest: { findFirst: deletionFindFirst },
  },
}));
// The detail page renders the client-side moderation buttons, which reach for
// the app router that only exists inside a real Next render.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
// Both pages ask for an admin before they read anything
// (src/lib/admin/guard.ts). That check has tests of its own, so here it simply
// lets the render through.
vi.mock('@/lib/admin/guard', () => ({
  requireAdminPage: vi.fn(async () => ({ id: 'admin_1', role: 'admin' })),
}));
vi.mock('@/lib/finance/ledger', () => ({
  eventFinance: vi.fn(async () => ({
    soldTickets: 0,
    checkedInTickets: 0,
    grossClp: 0,
    commissionClp: 0,
  })),
}));

import AdminEventsPage from '@/app/[locale]/admin/events/page';
import AdminEventDetailPage from '@/app/[locale]/admin/events/[id]/page';

const EVENT = {
  id: 'evt_1',
  title: 'Lecture',
  description: 'Test',
  venue: 'Santiago',
  address: 'Santiago',
  city: 'Santiago',
  startsAt: new Date('2026-08-20T13:00:00Z'),
  endsAt: new Date('2026-08-20T14:30:00Z'),
  coverImage: 'https://example.com/poster.jpg',
  status: 'IN_REVIEW' as const,
  isFree: true,
  scannerAddonPaid: false,
  contactName: null,
  contactEmail: null,
  contactPhone: null,
  moderationNotes: null,
  organizer: { name: 'Serg', email: 'organizer@example.com' },
};

async function renderPage(element: Promise<React.JSX.Element>) {
  return renderToStaticMarkup(await element);
}

describe('poster on the moderation list', () => {
  beforeEach(() => {
    findMany.mockReset();
    findUnique.mockReset();
  });

  it('renders the artwork for an event that has one', async () => {
    findMany.mockResolvedValue([EVENT]);
    const html = await renderPage(AdminEventsPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain('https://example.com/poster.jpg');
  });

  it('falls back to the black title poster when there is no artwork', async () => {
    findMany.mockResolvedValue([{ ...EVENT, coverImage: '' }]);
    const html = await renderPage(AdminEventsPage({ searchParams: Promise.resolve({}) }));
    expect(html).not.toContain('<img');
    // TitlePoster sets the title on a black card, so the row is never blank.
    expect(html).toContain('bg-black');
  });
});

describe('poster on the admin event page', () => {
  beforeEach(() => {
    findMany.mockReset();
    findUnique.mockReset();
  });

  it('renders the artwork beside the event facts', async () => {
    findUnique.mockResolvedValue({ ...EVENT, ticketTypes: [], moderationLogs: [] });
    const html = await renderPage(AdminEventDetailPage({ params: Promise.resolve({ id: 'evt_1' }) }));
    expect(html).toContain('https://example.com/poster.jpg');
    expect(html).toContain('Lecture poster');
    expect(html).toContain('Delete event');
  });

  it('falls back to the black title poster when there is no artwork', async () => {
    findUnique.mockResolvedValue({
      ...EVENT,
      coverImage: '',
      ticketTypes: [],
      moderationLogs: [],
    });
    const html = await renderPage(AdminEventDetailPage({ params: Promise.resolve({ id: 'evt_1' }) }));
    expect(html).not.toContain('<img');
    expect(html).toContain('bg-black');
  });
});

describe('event facts on the admin event page', () => {
  beforeEach(() => {
    findMany.mockReset();
    findUnique.mockReset();
  });

  async function renderDetail(overrides: Partial<typeof EVENT> = {}) {
    findUnique.mockResolvedValue({ ...EVENT, ...overrides, ticketTypes: [], moderationLogs: [] });
    return renderPage(AdminEventDetailPage({ params: Promise.resolve({ id: 'evt_1' }) }));
  }

  it('gives the start and the end a row each, as date then time', async () => {
    const html = await renderDetail();
    expect(html).toContain('Starts');
    expect(html).toContain('Ends');
    expect(html).toContain('Thu, Aug 20, 2026');
    expect(html).toContain('9:00 AM');
    expect(html).toContain('10:30 AM');
    // The single "start → end" line the two rows replaced.
    expect(html).not.toContain('→');
  });

  it('says the place once and links it to Maps', async () => {
    const html = await renderDetail();
    expect(html).not.toContain('Santiago, Santiago');
    expect(html).toContain('https://www.google.com/maps/search/?api=1&amp;query=Santiago');
  });

  it('does not repeat the city the address already names', async () => {
    const html = await renderDetail({
      venue: 'Centro GAM',
      address: 'Alameda 227, Santiago',
      city: 'Santiago',
    });
    expect(html).toContain('Alameda 227, Santiago, Centro GAM');
  });

  it('renders the description once, in its own block', async () => {
    const html = await renderDetail({ description: 'One line only' });
    expect(html.match(/One line only/g)).toHaveLength(1);
    expect(html).toContain('whitespace-pre-line break-words');
  });
});
