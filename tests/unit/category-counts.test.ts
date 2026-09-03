import { describe, expect, it } from 'vitest';
import { countListedShowCategories, listedShowInCategory } from '@/lib/data/categoryCounts';
import type { ListedShow } from '@/lib/data/shows';
import { EVENT_CATEGORIES } from '@/lib/taxonomy';

function show(id: string, categories: string[]): ListedShow {
  return {
    id,
    title: `Show ${id}`,
    startsAt: new Date('2026-09-04T23:00:00Z'),
    venue: null,
    category: categories[0] ?? '',
    categories,
    priceText: null,
    priceCents: null,
    currency: 'CLP',
    sourceUrl: null,
    imageUrl: null,
    theater: { name: 'Club Alicia', website: null, categories: [] },
  };
}

const listing = [
  show('1', ['fiesta-y-vida-nocturna']),
  show('2', ['concierto', 'fiesta-y-vida-nocturna']),
  show('3', []),
  show('4', ['bailongo']),
];

describe('a category chip and the page behind it', () => {
  // A number in a link is a promise about the page it opens: whatever the
  // strip counts under a category, the filtered page has to list.
  it('counts exactly what the filter finds, category by category', () => {
    const counts = countListedShowCategories(listing);

    for (const category of EVENT_CATEGORIES) {
      expect([category, counts.get(category) ?? 0]).toEqual([
        category,
        listing.filter((show) => listedShowInCategory(show, category)).length,
      ]);
    }
  });

  it('files a listing with no category of its own under "otros"', () => {
    expect(listedShowInCategory(show('3', []), 'otros')).toBe(true);
    expect(listedShowInCategory(show('4', ['bailongo']), 'otros')).toBe(true);
    expect(listedShowInCategory(show('1', ['fiesta-y-vida-nocturna']), 'otros')).toBe(false);
  });
});
