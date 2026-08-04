import { vi } from 'vitest';
import { retiredCoverWhere } from '@/lib/event-cleanup';

// event-cover.ts pulls in Prisma-free helpers only, but event-cleanup.ts does
// reach for the client at module scope.
vi.mock('@/lib/prisma', () => ({ prisma: {} }));

const { isStoredEventCover } = await import('@/lib/storage/event-cover');

const BLOB = 'https://abc123xyz.public.blob.vercel-storage.com/events/1750000000-uuid.webp';

describe('isStoredEventCover', () => {
  it('recognises a poster uploaded to Vercel Blob', () => {
    expect(isStoredEventCover(BLOB)).toBe(true);
  });

  it('recognises a poster written to the local uploads directory', () => {
    expect(isStoredEventCover('/uploads/events/1750000000-uuid.webp')).toBe(true);
    expect(isStoredEventCover('  /uploads/events/1750000000-uuid.jpg  ')).toBe(true);
  });

  // The decisive case: coverImage also holds URLs an organizer pasted into the
  // form. Deleting one would reach for someone else's server, and clearing the
  // column would wipe a poster we never stored.
  it('leaves a URL the organizer pasted alone', () => {
    expect(isStoredEventCover('https://teatro.cl/afiches/hamlet.jpg')).toBe(false);
    expect(isStoredEventCover('https://picsum.photos/800/600')).toBe(false);
  });

  it('rejects a lookalike host that is not our blob store', () => {
    expect(isStoredEventCover('https://public.blob.vercel-storage.com.evil.tld/events/x.webp')).toBe(
      false
    );
    expect(isStoredEventCover('http://abc.public.blob.vercel-storage.com/events/x.webp')).toBe(false);
  });

  it('rejects a blob URL outside the events prefix', () => {
    expect(isStoredEventCover('https://abc.public.blob.vercel-storage.com/invoices/x.pdf')).toBe(
      false
    );
  });

  it('rejects a local path that escapes the uploads directory', () => {
    expect(isStoredEventCover('/uploads/events/../../.env')).toBe(false);
    expect(isStoredEventCover('/uploads/events/nested/x.webp')).toBe(false);
  });

  it('treats empty and missing values as nothing to delete', () => {
    expect(isStoredEventCover('')).toBe(false);
    expect(isStoredEventCover('   ')).toBe(false);
    expect(isStoredEventCover(null)).toBe(false);
    expect(isStoredEventCover(undefined)).toBe(false);
  });
});

describe('retiredCoverWhere', () => {
  const cutoff = new Date('2026-07-05T00:00:00Z');

  it('only targets events that are finished for good', () => {
    const where = retiredCoverWhere(cutoff);
    expect(where.status).toEqual({ in: ['COMPLETED', 'CANCELLED', 'ARCHIVED'] });
  });

  it('anchors on completedAt, falling back to endsAt for older rows', () => {
    // Rows completed before `completedAt` was written have no anchor of their
    // own; without the fallback their posters would never be collected.
    expect(retiredCoverWhere(cutoff).OR).toEqual([
      { completedAt: { lt: cutoff } },
      { completedAt: null, endsAt: { lt: cutoff } },
    ]);
  });

  it('skips events with no poster at all', () => {
    expect(retiredCoverWhere(cutoff).NOT).toEqual({ coverImage: '' });
  });
});
