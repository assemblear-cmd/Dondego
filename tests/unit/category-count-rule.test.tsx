import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ListedShow } from '@/lib/data/shows';

// One rule, held here for every listing page on the site: the number printed
// beside a filter is a promise about the page that filter opens.
//
// It broke twice over on /calendario. A chip counted the whole listing while
// a second filter nobody could see narrowed the page — "Gratis 24" over one
// free nightlife event. And every counter files a listing that declares no
// known category under "otros", while the pages filtered themselves with
// `categories.includes('otros')`, which those listings never match.
//
// So this walks each page's own strip, follows every chip, and counts what
// comes back.

const listing = vi.hoisted(() => [] as unknown[]);

vi.mock('@/lib/data/shows', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/shows')>()),
  getCalendarShows: async () => listing,
  getShowsForDate: async () => listing,
  getWeekendShows: async () => listing,
  searchListedShows: async () => listing,
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/calendario',
  useRouter: () => ({ push: vi.fn() }),
}));

import { CalendarListing } from '@/app/[locale]/calendario/CalendarListing';
import { DateListing } from '@/app/[locale]/calendario/[date]/DateListing';
import { readCalendarFilter } from '@/lib/calendar-filters';
import { isEventCategory } from '@/lib/taxonomy';
import EventsPage from '@/app/[locale]/events/page';
import WeekendPage from '@/app/[locale]/fin-de-semana/page';

const DATE = '2026-09-04';

function show(
  id: string,
  categories: string[],
  { free = false, day = DATE }: { free?: boolean; day?: string } = {}
): ListedShow {
  return {
    id,
    title: `Evento ${id}`,
    startsAt: new Date(`${day}T23:00:00Z`),
    venue: null,
    category: categories[0] ?? '',
    categories,
    priceText: null,
    priceCents: free ? 0 : 1_200_000,
    currency: 'CLP',
    sourceUrl: `https://example.cl/${id}`,
    imageUrl: null,
    theater: { name: 'Club Alicia', website: null, categories: [] },
  };
}

// Every shape a category chip has to survive: a listing under two categories
// at once, one that declares nothing, and one whose only slug the taxonomy
// does not know — the last two are what "Otros" is made of.
const SHOWS = [
  show('fiesta-libre', ['fiesta-y-vida-nocturna'], { free: true }),
  show('fiesta-concierto', ['concierto', 'fiesta-y-vida-nocturna']),
  show('sin-categoria', [], { free: true }),
  show('slug-desconocido', ['bailongo']),
  show('teatro', ['obra-de-teatro'], { day: '2026-09-05' }),
  show('familia', ['familia'], { free: true, day: '2026-09-05' }),
  show('cine', ['cine'], { day: '2026-09-05' }),
  show('cocina', ['gastronomia'], { free: true, day: '2026-09-05' }),
];

type Chip = { label: string; href: string; count: number };

function parse(markup: string): HTMLDivElement {
  const host = document.createElement('div');
  host.innerHTML = markup;
  return host;
}

/** The filters a page offers, as the reader reads them: a name and a number. */
function chips(markup: string): Chip[] {
  const seen = new Map<string, Chip>();

  for (const link of Array.from(parse(markup).querySelectorAll('a[href]'))) {
    const count = link.querySelector('span:last-child')?.textContent?.trim() ?? '';
    if (!/^\d+$/.test(count)) continue;
    const href = link.getAttribute('href')!;
    const label = (link.textContent ?? '').replace(/\d+$/, '').trim();
    if (!seen.has(href)) seen.set(href, { label, href, count: Number(count) });
  }

  return [...seen.values()];
}

/** The events the page lists, one poster each. */
function listed(markup: string): number {
  return parse(markup).querySelectorAll('a[href^="/shows/"]').length;
}

function query(href: string): Record<string, string> {
  return Object.fromEntries(new URL(href, 'http://dondego.cl').searchParams);
}

/** What Next hands a page: its params and its query, each behind a promise. */
function pageProps(searchParams: Record<string, string>) {
  return {
    params: Promise.resolve({ locale: 'es' as const }),
    searchParams: Promise.resolve(searchParams),
  };
}

const PAGES: { name: string; render: (searchParams: Record<string, string>) => Promise<string> }[] =
  [
    {
      name: '/calendario',
      render: async (searchParams) =>
        renderToStaticMarkup(
          await CalendarListing({ locale: 'es', ...readCalendarFilter(searchParams) })
        ),
    },
    {
      name: '/calendario/[date]',
      // The reader's address carries the filter in its query; the middleware
      // hands it to the page as a path segment, and this does the same.
      render: async ({ category }) =>
        renderToStaticMarkup(
          await DateListing({
            locale: 'es',
            date: DATE,
            category: isEventCategory(category) ? category : undefined,
          })
        ),
    },
    {
      name: '/fin-de-semana',
      render: async (searchParams) =>
        renderToStaticMarkup(await WeekendPage(pageProps(searchParams))),
    },
    {
      name: '/events',
      render: async (searchParams) =>
        renderToStaticMarkup(await EventsPage(pageProps(searchParams))),
    },
  ];

describe('a number beside a filter is a promise about the page behind it', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-03T15:00:00Z'));
    listing.length = 0;
    listing.push(...SHOWS);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(PAGES)('$name lists exactly what each of its chips counts', async ({ render }) => {
    const offenders: string[] = [];

    for (const chip of chips(await render({}))) {
      const events = listed(await render(query(chip.href)));
      if (events !== chip.count) {
        offenders.push(`${chip.label} (${chip.href}): counted ${chip.count}, listed ${events}`);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('offers at least the filters the fixture is built to exercise', async () => {
    const labels = chips(await PAGES[0].render({})).map((chip) => chip.label);

    expect(labels).toEqual(expect.arrayContaining(['Gratis', 'Fiesta', 'Otros']));
  });
});

// The rule in code: one function decides what a category holds, so a counter
// and the page it links to cannot answer differently. `categories.includes()`
// is how they drifted apart, and it reads so naturally that it came back on
// four pages at once — hence this.
describe('the rule every listing surface filters by', () => {
  const SURFACES = ['src/app', 'src/lib/data', 'src/lib/mobile'];
  const OWN_WAY = /\.categories\.includes\(/;

  function sources(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return sources(path);
      return /\.tsx?$/.test(entry.name) ? [path] : [];
    });
  }

  it('leaves no page or query filtering categories its own way', () => {
    const offenders = SURFACES.flatMap(sources).flatMap((path) =>
      readFileSync(path, 'utf-8')
        .split('\n')
        .flatMap((line, index) => (OWN_WAY.test(line) ? [`${path}:${index + 1}`] : []))
    );

    // Ask `inEventCategory` (src/lib/taxonomy.ts) instead: it files a listing
    // that declares no known category under "otros", which is where every
    // count on the site already puts it.
    expect(offenders).toEqual([]);
  });
});
