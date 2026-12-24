import type { ListedShow } from '@/lib/data/shows';

// The menus are on every page, so where they lead is what the site tells a
// search engine is important. Two rules are held here: a category or a
// collection with a page of its own is linked at that page and not at a filter
// that asks not to be indexed, and the number beside it is still the number of
// events that page lists.

const calendar = vi.hoisted(() => [] as unknown[]);
const upcoming = vi.hoisted(() => [] as unknown[]);

vi.mock('@/lib/data/shows', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/shows')>()),
  getCalendarShows: async () => calendar,
  getAllUpcomingShows: async () => upcoming,
}));
vi.mock('@/lib/data/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/cache')>()),
  cachedListing: (_key: string, load: unknown) => load,
}));

import { getLandingShows } from '@/lib/data/landingShows';
import { getCategoryNavLinks, getCategoryStripLinks, getVibeNavLinks } from '@/lib/data/navSections';
import { resolveLanding } from '@/lib/landings';

function show(id: string, categories: string[], priceCents: number | null = 2_000_000): ListedShow {
  return {
    id,
    title: `Evento ${id}`,
    startsAt: new Date('2027-02-01T23:00:00Z'),
    venue: null,
    category: categories[0] ?? '',
    categories,
    priceText: null,
    priceCents,
    isFree: priceCents === 0,
    currency: 'CLP',
    sourceUrl: `https://example.cl/e/${id}`,
    imageUrl: null,
    theater: { name: 'Club Alicia', website: null, categories: [] },
  };
}

const NEAR = [show('a', ['concierto']), show('b', ['tecnologia']), show('c', ['familia'], 0)];
const LATER = [show('d', ['concierto']), show('e', ['concierto'], 0), show('f', ['tecnologia'])];

beforeEach(() => {
  calendar.splice(0, calendar.length, ...NEAR);
  upcoming.splice(0, upcoming.length, ...NEAR, ...LATER);
});

describe('where the menus lead', () => {
  it('links a category with a landing to the landing', async () => {
    const links = await getCategoryNavLinks('es');
    expect(links.map((link) => link.href)).toContain('/conciertos');
    expect(links.map((link) => link.href)).toContain('/ninos');
    expect(links.some((link) => link.href.includes('category=concierto'))).toBe(false);
  });

  it('keeps the calendar filter for a category without one', async () => {
    const links = await getCategoryStripLinks('es');
    expect(links).toContainEqual({
      href: '/calendario?category=tecnologia',
      label: 'Tecnología',
      // The calendar's own count: the page this opens stops at its horizon.
      count: 1,
    });
  });

  it('prints beside a landing as many events as the landing lists', async () => {
    const links = [...(await getCategoryStripLinks('es')), ...(await getVibeNavLinks('es'))];
    const landings = links.filter((link) => !link.href.includes('?'));
    expect(landings.map((link) => link.href)).toEqual(
      expect.arrayContaining(['/conciertos', '/gratis', '/menos-de-10000'])
    );
    for (const link of landings) {
      const listed = await getLandingShows(resolveLanding(link.href.slice(1))!, '2026-12-23');
      expect([link.href, link.count]).toEqual([link.href, listed.length]);
    }
  });
});

describe('a landing with no moment in it', () => {
  it('reads past the nearest 200 events', async () => {
    // A comuna, a price or a kind whose first event came 201st used to have an
    // empty page: the filter ran over a list that had already been cut.
    const theatre = Array.from({ length: 250 }, (_, i) => show(`t${i}`, ['obra-de-teatro']));
    upcoming.splice(0, upcoming.length, ...theatre, show('gratis', ['concierto'], 0));
    expect(await getLandingShows(resolveLanding('gratis')!, '2026-12-23')).toHaveLength(1);
  });
});
