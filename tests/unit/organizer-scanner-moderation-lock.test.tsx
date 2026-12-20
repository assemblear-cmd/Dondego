import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// Nothing can be checked in before an event clears moderation, so the console
// locks the scanner instead of linking into a camera for a door that cannot
// exist yet.
const db = vi.hoisted(() => ({
  eventFindUnique: vi.fn(),
  eventFinance: vi.fn(async () => ({
    soldTickets: 0,
    checkedInTickets: 0,
    grossClp: 0,
    commissionClp: 0,
    netClp: 0,
    paidOutClp: 0,
    availableClp: 0,
    isCompleted: false,
  })),
  eventHasHistory: vi.fn(async () => false),
  deletionFindFirst: vi.fn(async () => null),
}));

const locale = vi.hoisted(() => ({ value: undefined as string | undefined }));

vi.mock('next/headers', () => ({
  cookies: () => ({ get: () => (locale.value ? { value: locale.value } : undefined) }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    event: { findUnique: db.eventFindUnique },
    eventDeletionRequest: { findFirst: db.deletionFindFirst },
  },
}));
vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => ({ id: 'org-1', role: 'ORGANIZER' })),
}));
vi.mock('@/lib/finance/ledger', () => ({ eventFinance: db.eventFinance }));
vi.mock('@/lib/organizer/event-deletion', () => ({ eventHasHistory: db.eventHasHistory }));

import OrganizerEventPage from '@/app/[locale]/organizer/events/[id]/page';

function stubEvent(status: string) {
  db.eventFindUnique.mockResolvedValue({
    id: 'evt-1',
    title: 'Lecture 42',
    organizerId: 'org-1',
    status,
    isFree: true,
    startsAt: new Date('2026-08-25T13:00:00Z'),
    endsAt: new Date('2026-08-25T15:00:00Z'),
    address: 'Av. Providencia 1',
    city: 'Santiago',
    venueName: null,
    coverImage: null,
    completedAt: null,
    moderationNotes: null,
    ticketTypes: [],
  });
}

// The scanner lives in the console's Options menu, so reading it means
// rendering the page for real and opening the menu.
async function scannerRow(label: string) {
  render(await OrganizerEventPage({ params: Promise.resolve({ id: 'evt-1' }) }));
  fireEvent.click(screen.getByRole('button', { name: /Opciones|Options/ }));
  // The row's own label is its first text node — a locked row carries the
  // reason in a second one, and "Scanner access" is a different row entirely.
  return screen
    .getAllByRole('menuitem')
    .find((item) => item.firstChild?.nodeValue === label)!;
}

beforeEach(() => {
  locale.value = undefined;
});

afterEach(cleanup);

describe('the scanner row while an event is in moderation', () => {
  it.each(['SUBMITTED', 'IN_REVIEW', 'APPROVED'])('is locked in %s', async (status) => {
    stubEvent(status);
    const row = await scannerRow('Escáner');

    // The row stays in the menu, greyed out and saying why, instead of going
    // missing — an action that disappears reads as a missing feature.
    expect(row).toHaveAttribute('aria-disabled');
    expect(row).not.toHaveAttribute('href');
    expect(row.textContent).toContain('Espera la verificación del evento');
  });

  it('says so in English when the locale cookie asks for it', async () => {
    locale.value = 'en';
    stubEvent('SUBMITTED');
    const row = await scannerRow('Scanner');

    expect(row).toHaveAttribute('aria-disabled');
    expect(row.textContent).toContain('Wait for the event to be verified');
  });

  it('still links into the scanner once the event is published', async () => {
    stubEvent('PUBLISHED');
    const row = await scannerRow('Escáner');

    expect(row).toHaveAttribute('href', '/organizer/scanner?eventId=evt-1');
    expect(row.textContent).not.toContain('Espera la verificación del evento');
  });

  it('leaves a draft alone — moderation has not been asked for yet', async () => {
    stubEvent('DRAFT');
    const row = await scannerRow('Escáner');

    expect(row).toHaveAttribute('href', '/organizer/scanner?eventId=evt-1');
  });
});
