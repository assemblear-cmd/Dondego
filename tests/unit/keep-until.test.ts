// How long a page may be kept when its words are only true until some moment.
// The route's own window is a constant; the rest is asked for here, by reading
// an entry that lives exactly that long.

const windows = vi.hoisted(() => [] as unknown[]);

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache: (load: () => unknown, _key: string[], options: { revalidate: number }) => {
    windows.push(options.revalidate);
    return load;
  },
}));

import { LISTING_REVALIDATE_SECONDS, NOW_REVALIDATE_SECONDS, keepUntil } from '@/lib/data/cache';

const NOW = new Date('2026-12-24T01:00:00Z');

beforeEach(() => {
  windows.length = 0;
});

describe('a page that is true until a moment', () => {
  it('is kept exactly until then', async () => {
    // Midnight in Santiago, two hours on.
    await keepUntil(new Date('2026-12-24T03:00:00Z'), NOW);
    expect(windows).toEqual([7200]);
  });

  it('asks for a whole number of seconds, which is all Next takes', async () => {
    await keepUntil(new Date('2026-12-24T01:00:00.250Z'), NOW);
    expect(windows).toEqual([1]);
  });

  it('keeps its usual window when the moment is past or beyond it', async () => {
    await keepUntil(new Date('2026-12-23T03:00:00Z'), NOW);
    await keepUntil(NOW, NOW);
    await keepUntil(new Date('2027-02-12T00:00:00Z'), NOW);
    expect(windows).toEqual([]);
  });
});

describe('the two windows', () => {
  // The host's free plan is 4 hours of CPU in 30 days. At five minutes nearly
  // every crawler's visit was a render, and the site was switched off for it.
  it('keeps a listing for a day and what starts now for an hour', () => {
    expect(LISTING_REVALIDATE_SECONDS).toBe(24 * 60 * 60);
    expect(NOW_REVALIDATE_SECONDS).toBe(60 * 60);
  });
});
