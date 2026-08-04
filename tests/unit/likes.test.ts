import { vi } from 'vitest';

// likes.ts reaches for Prisma at module scope; these tests only exercise the
// pure key mapping, so the client is stubbed out rather than connected to.
vi.mock('@/lib/prisma', () => ({ prisma: {} }));

const { listedShowLikeKey, nativeLikeKey, scrapedLikeKey } = await import('@/lib/likes');

describe('like keys', () => {
  it('uses the mobile wire-id form, so web and Android share one store', () => {
    expect(nativeLikeKey('abc123')).toBe('event_abc123');
    expect(scrapedLikeKey('abc123')).toBe('show_abc123');
  });

  it('keys a native organizer event by its Event id', () => {
    // Native events enter the listing with an internal /events/ link and the
    // Event id, which is what /api/v1/me/likes resolves "event_" keys against.
    expect(listedShowLikeKey({ id: 'evt1', sourceUrl: '/events/evt1' })).toBe('event_evt1');
  });

  it('keys a scraped listing by its Show id', () => {
    expect(listedShowLikeKey({ id: 'shw1', sourceUrl: 'https://gam.cl/obras/hamlet' })).toBe(
      'show_shw1'
    );
  });

  it('treats a listing without a link as scraped rather than native', () => {
    expect(listedShowLikeKey({ id: 'shw2', sourceUrl: null })).toBe('show_shw2');
  });
});
