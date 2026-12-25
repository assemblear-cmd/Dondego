import { renderToStaticMarkup } from 'react-dom/server';

// The organizer console links into the scanner with the event already chosen.
// Regression guard: an event still in moderation used to fall through the
// published-only picker query and drop staff back on the event picker.
const db = vi.hoisted(() => ({
  eventFindUnique: vi.fn(async () => ({
    id: 'evt-moderated',
    title: 'Lecture 42',
    startsAt: new Date('2026-08-25T13:00:00Z'),
    isFree: true,
    coverImage: null,
    status: 'IN_MODERATION',
    organizerId: 'usr-1',
  })),
  eventFindMany: vi.fn(async () => [
    {
      id: 'evt-other',
      title: 'Some other published event',
      startsAt: new Date('2026-08-20T13:00:00Z'),
      isFree: true,
      coverImage: null,
      status: 'PUBLISHED',
    },
  ]),
  scannerAccessFindFirst: vi.fn(async () => null),
  scannerAccessUpdate: vi.fn(async () => ({})),
  userFindUnique: vi.fn(async () => ({ email: 'organizer@example.com' })),
}));

const notFound = vi.hoisted(() => vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
}));

vi.mock('next/headers', () => ({
  cookies: () => ({ get: () => ({ value: 'en' }) }),
}));
vi.mock('next/navigation', () => ({ notFound }));
vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => ({ id: 'usr-1', role: 'organizer', email: 'organizer@example.com' })),
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    event: { findUnique: db.eventFindUnique, findMany: db.eventFindMany },
    eventScannerAccess: {
      findFirst: db.scannerAccessFindFirst,
      update: db.scannerAccessUpdate,
    },
    user: { findUnique: db.userFindUnique },
  },
}));

import OrganizerScannerPage from '@/app/[locale]/organizer/scanner/page';

describe('organizer scanner direct launch', () => {
  it('opens on the requested event even while it is in moderation', async () => {
    const html = renderToStaticMarkup(
      await OrganizerScannerPage({ searchParams: Promise.resolve({ eventId: 'evt-moderated' }) })
    );

    // No picker, and nothing from the published-only list leaks in.
    expect(html).not.toContain('<select');
    expect(html).not.toContain('Some other published event');
    expect(db.eventFindMany).not.toHaveBeenCalled();
    expect(notFound).not.toHaveBeenCalled();
  });

  it('404s instead of falling back to the picker when the event is not scannable', async () => {
    db.eventFindUnique.mockResolvedValueOnce(null as never);

    await expect(
      OrganizerScannerPage({ searchParams: Promise.resolve({ eventId: 'evt-missing' }) })
    ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalled();
  });

  it('still shows the picker when no event was requested', async () => {
    const html = renderToStaticMarkup(await OrganizerScannerPage({}));

    expect(html).toContain('<select');
    expect(html).toContain('Some other published event');
  });
});
