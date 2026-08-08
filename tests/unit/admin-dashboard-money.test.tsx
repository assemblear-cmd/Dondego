import { renderToStaticMarkup } from 'react-dom/server';

// The dashboard is a Server Component that reads Prisma directly, so the
// database is the only thing that needs standing in for.
const db = vi.hoisted(() => ({
  eventCount: vi.fn(async () => 0),
  eventFindMany: vi.fn(async () => []),
  promoCount: vi.fn(async () => 0),
  payoutCount: vi.fn(async () => 0),
  payoutAggregate: vi.fn(async () => ({ _sum: { amountClp: 40000 } })),
  orderFindMany: vi.fn(async () => []),
  scanFindMany: vi.fn(async () => []),
  ledgerGroupBy: vi.fn(async () => [
    { type: 'TICKET_SALE_GROSS', _sum: { amountClp: 500000 } },
    { type: 'PLATFORM_COMMISSION', _sum: { amountClp: -50000 } },
    { type: 'ORGANIZER_NET_CREDIT', _sum: { amountClp: 450000 } },
  ]),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    event: { count: db.eventCount, findMany: db.eventFindMany },
    promotionOrderItem: { count: db.promoCount },
    payoutRequest: { count: db.payoutCount, aggregate: db.payoutAggregate },
    order: { findMany: db.orderFindMany },
    ticketScan: { findMany: db.scanFindMany },
    ledgerTransaction: { groupBy: db.ledgerGroupBy },
  },
}));

import AdminDashboardPage from '@/app/admin/page';

const MONEY_TILES = [
  'Gross ticket sales',
  'Platform commission',
  'Organizer payable',
  'Held in payout requests',
];

describe('money tiles on the admin dashboard', () => {
  it('keeps the four totals folded into a collapsed sub-panel', async () => {
    const html = renderToStaticMarkup(await AdminDashboardPage());

    // <details> without `open` — the tiles are in the markup but not on screen
    // until the admin asks for them.
    expect(html).toContain('<details');
    expect(html).not.toContain('<details open');
    for (const label of MONEY_TILES) expect(html).toContain(label);
  });

  it('leaves the review queues visible outside the panel', async () => {
    const html = renderToStaticMarkup(await AdminDashboardPage());

    // The queues are what an admin opens this page for, so they must not have
    // been swept into the disclosure along with the money.
    const [beforePanel] = html.split('<details');
    expect(beforePanel).toContain('Event submissions awaiting review');
    expect(beforePanel).toContain('Payout requests awaiting review');
  });
});
