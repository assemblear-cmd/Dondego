import { renderToStaticMarkup } from 'react-dom/server';

// The organizer event console is a Server Component reading Prisma and the
// ledger directly, so those are the only things that need standing in for.
const db = vi.hoisted(() => ({
  eventFindUnique: vi.fn(),
  eventFinance: vi.fn(),
  eventHasHistory: vi.fn(async () => true),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: { event: { findUnique: db.eventFindUnique } },
}));
vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => ({ id: 'org-1', role: 'ORGANIZER' })),
}));
vi.mock('@/lib/finance/ledger', () => ({ eventFinance: db.eventFinance }));
vi.mock('@/lib/organizer/event-deletion', () => ({ eventHasHistory: db.eventHasHistory }));

import OrganizerEventPage from '@/app/organizer/events/[id]/page';
import { defaultLocale, getDictionary } from '@/i18n/config';

// Money wording comes from the dictionary so the assertions survive translation
// — what is being tested is which figures a free event hides, not their copy.
const t = getDictionary(defaultLocale).organizer.console;

const FINANCE = {
  soldTickets: 4,
  checkedInTickets: 1,
  grossClp: 0,
  commissionClp: 0,
  netClp: 0,
  paidOutClp: 0,
  availableClp: 0,
  isCompleted: false,
};

function stubEvent(isFree: boolean) {
  db.eventFindUnique.mockResolvedValue({
    id: 'evt-1',
    title: 'Lecture',
    organizerId: 'org-1',
    status: 'PUBLISHED',
    isFree,
    startsAt: new Date('2026-08-20T13:00:00Z'),
    endsAt: new Date('2026-08-20T15:00:00Z'),
    address: 'Av. Providencia 1',
    city: 'Santiago',
    venueName: null,
    coverImage: null,
    completedAt: null,
    moderationNotes: null,
    ticketTypes: [{ id: 'tt-1', sold: 4, quantity: 100 }],
  });
  db.eventFinance.mockResolvedValue(FINANCE);
}

// Every label and link that only makes sense when money can change hands.
const MONEY_UI = [
  t.revenue,
  t.organizerNet,
  t.availableForPayout.split('{')[0].trim(),
  '/organizer/events/evt-1/finance',
  t.tabFinance,
];

describe('the organizer console for a free event', () => {
  it('shows no finance tab and no money figures', async () => {
    stubEvent(true);
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: { id: 'evt-1' } }));

    expect(html).toContain(t.freeEvent);
    for (const label of MONEY_UI) expect(html).not.toContain(label);
    // A free event still has an attendance side, and it stays.
    expect(html).toContain(t.ticketsSold);
    expect(html).toContain(t.checkedIn);
    expect(html).toContain('/organizer/events/evt-1/tickets');
    expect(html).toContain('/organizer/events/evt-1/access');
  });

  it('keeps every money figure for a paid event', async () => {
    stubEvent(false);
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: { id: 'evt-1' } }));

    expect(html).toContain(t.paidEvent);
    for (const label of MONEY_UI) expect(html).toContain(label);
  });
});
