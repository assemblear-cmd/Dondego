import { vi } from 'vitest';
import { retiredCoverWhere, selectOrphanCovers } from '@/lib/event-cleanup';

// event-cover.ts pulls in Prisma-free helpers only, but event-cleanup.ts does
// reach for the client at module scope.
vi.mock('@/lib/prisma', () => ({ prisma: {} }));

const { isStoredEventCover, storedCoverKey } = await import('@/lib/storage/event-cover');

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

describe('storedCoverKey', () => {
  it('reduces both URL shapes of the same poster to one key', () => {
    // The store lists a pathname, the row holds whatever put() returned. They
    // have to meet somewhere for the sweep to compare them at all.
    expect(storedCoverKey(BLOB)).toBe('1750000000-uuid.webp');
    expect(storedCoverKey('/uploads/events/1750000000-uuid.webp')).toBe('1750000000-uuid.webp');
  });

  it('refuses to key anything we did not store', () => {
    expect(storedCoverKey('https://teatro.cl/afiches/hamlet.jpg')).toBeNull();
    expect(storedCoverKey('')).toBeNull();
    expect(storedCoverKey(null)).toBeNull();
  });
});

describe('selectOrphanCovers', () => {
  const cutoff = new Date('2026-08-03T00:00:00Z');
  const old = new Date('2026-08-01T00:00:00Z');
  const fresh = new Date('2026-08-03T12:00:00Z');

  it('collects a file no event points at once it is old enough', () => {
    const orphans = selectOrphanCovers(
      [{ key: 'abandoned.webp', uploadedAt: old }],
      new Set<string>(),
      cutoff
    );
    expect(orphans.map((o) => o.key)).toEqual(['abandoned.webp']);
  });

  // The one that matters: a poster is uploaded the moment the file is chosen,
  // so an unreferenced file may simply belong to a form still being filled in.
  it('leaves a recent upload alone even though nothing references it yet', () => {
    const orphans = selectOrphanCovers(
      [{ key: 'still-in-the-form.webp', uploadedAt: fresh }],
      new Set<string>(),
      cutoff
    );
    expect(orphans).toEqual([]);
  });

  it('never collects a file an event still points at, however old', () => {
    const orphans = selectOrphanCovers(
      [{ key: 'in-use.webp', uploadedAt: new Date('2020-01-01T00:00:00Z') }],
      new Set(['in-use.webp']),
      cutoff
    );
    expect(orphans).toEqual([]);
  });

  it('judges each file on its own', () => {
    const orphans = selectOrphanCovers(
      [
        { key: 'in-use.webp', uploadedAt: old },
        { key: 'abandoned.webp', uploadedAt: old },
        { key: 'fresh.webp', uploadedAt: fresh },
      ],
      new Set(['in-use.webp']),
      cutoff
    );
    expect(orphans.map((o) => o.key)).toEqual(['abandoned.webp']);
  });

  it('collects nothing when the store is empty', () => {
    expect(selectOrphanCovers([], new Set(['in-use.webp']), cutoff)).toEqual([]);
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
