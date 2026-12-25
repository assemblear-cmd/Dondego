import { renderToStaticMarkup } from 'react-dom/server';
import type { ListedShow } from '@/lib/data/shows';

const shows = vi.hoisted(() => [] as unknown[]);

vi.mock('@/lib/data/shows', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/shows')>()),
  getCalendarShows: async () => shows,
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/calendario',
  useRouter: () => ({ push: vi.fn() }),
}));

import { CalendarListing } from '@/app/[locale]/calendario/CalendarListing';
import { readCalendarFilter } from '@/lib/calendar-filters';

const START = new Date('2026-09-04T23:00:00Z');

function show(id: string, categories: string[], free: boolean): ListedShow {
  return {
    id,
    title: `Evento ${id}`,
    startsAt: START,
    venue: null,
    category: categories[0] ?? '',
    categories,
    priceText: null,
    priceCents: free ? 0 : 12_000_00,
    currency: 'CLP',
    sourceUrl: null,
    imageUrl: null,
    theater: { name: 'Club Alicia', website: null, categories: [] },
  };
}

/** The bar's current entry, as label and count. */
function currentChip(markup: string): string {
  const host = document.createElement('div');
  host.innerHTML = markup;
  return (host.querySelector('[aria-current="page"]')?.textContent ?? '').trim();
}

/** The events on the page, by the title each poster is labelled with. */
function listedTitles(markup: string): string[] {
  const host = document.createElement('div');
  host.innerHTML = markup;
  return Array.from(host.querySelectorAll('a[href^="/shows/"]')).map(
    (node) => (node.getAttribute('aria-label') ?? '').split(' — ')[0]
  );
}

async function calendar(searchParams: { vibe?: string; category?: string }): Promise<string> {
  return renderToStaticMarkup(
    await CalendarListing({ locale: 'es', ...readCalendarFilter(searchParams) })
  );
}

describe('the calendar lists what its highlighted chip counts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-03T15:00:00Z'));
    shows.length = 0;
    shows.push(
      show('libre-fiesta', ['fiesta-y-vida-nocturna'], true),
      show('libre-concierto', ['concierto'], true),
      show('libre-teatro', ['obra-de-teatro'], true),
      show('pagada-fiesta', ['fiesta-y-vida-nocturna'], false)
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows every free event under the free chip', async () => {
    const markup = await calendar({ vibe: 'gratis' });

    expect(currentChip(markup)).toBe('Gratis3');
    expect(listedTitles(markup).sort()).toEqual([
      'Evento libre-concierto',
      'Evento libre-fiesta',
      'Evento libre-teatro',
    ]);
  });

  // The bug: a category left over in the URL cut the free listing down to one
  // event while the bar still read "Gratis 3".
  it('drops a category the bar cannot show as current', async () => {
    const markup = await calendar({ vibe: 'gratis', category: 'fiesta-y-vida-nocturna' });

    expect(currentChip(markup)).toBe('Gratis3');
    expect(listedTitles(markup)).toHaveLength(3);
  });

  it('shows every event of a category under its own chip', async () => {
    const markup = await calendar({ category: 'fiesta-y-vida-nocturna' });

    expect(currentChip(markup)).toBe('Fiesta2');
    expect(listedTitles(markup).sort()).toEqual(['Evento libre-fiesta', 'Evento pagada-fiesta']);
  });
});
