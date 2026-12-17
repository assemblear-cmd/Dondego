import { scrapeSource } from '@/lib/scrapers';

// A source that re-files an event under a new address leaves the old row
// behind: its page redirects instead of answering 404, so the page check in
// retireVanishedShows never lets it go. The run that stores the new address is
// the only one that can tell. See src/lib/scrapers/staleShows.ts.

const THEATER = {
  id: 'theater-1',
  slug: 'municipalidad-lo-barnechea',
  name: 'Municipalidad de Lo Barnechea',
  adapter: 'ical',
  website: 'https://example.cl/eventos/',
  eventSources: ['https://example.cl/events.ics'],
  categories: ['centro-cultural'],
  isActive: true,
};

const FEED = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:1@example.cl
DTSTART:20991219T150000Z
DTEND:20991220T220000Z
URL:https://example.cl/feria-bocas-moradas-navidad/
SUMMARY:Feria Bocas Moradas - Navidad
ATTACH;FMTTYPE=image/jpeg:https://example.cl/uploads/feria.jpeg
LOCATION:Espacio Urbano La Dehesa\\, Av. La Dehesa 1445\\, Lo Barnechea
END:VEVENT
END:VCALENDAR`;

/** The row stored under the address the source has since abandoned. */
const OLD_ROW = {
  id: 'show-old',
  title: 'Feria Bocas Moradas - Navidad',
  startsAt: new Date('2099-12-19T15:00:00Z'),
  venue: 'Espacio Urbano La Dehesa',
};

const prismaMock = vi.hoisted(() => ({
  theater: { findFirst: vi.fn(), update: vi.fn() },
  show: {
    findMany: vi.fn(),
    deleteMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    upsert: vi.fn(),
  },
}));

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }));

vi.mock('@/lib/scrapers/http', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/scrapers/http')>()),
  fetchText: vi.fn(async () => FEED),
}));

describe('scrapeSource — a listing the source moved', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.theater.findFirst.mockResolvedValue(THEATER);
    prismaMock.theater.update.mockResolvedValue(THEATER);
    prismaMock.show.upsert.mockResolvedValue({});
    prismaMock.show.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.show.findMany.mockImplementation(async (args: { where: Record<string, unknown> }) => {
      // The venue's other live rows — the query retireSupersededShows makes.
      if ('startsAt' in args.where) return [OLD_ROW];
      // The identity repair, then the stale-page candidates: nothing to do.
      return [];
    });
  });

  it('takes the old address off the site and counts it as delisted', async () => {
    const result = await scrapeSource('municipalidad-lo-barnechea');

    expect(result?.ok).toBe(true);
    expect(result?.upserted).toBe(1);
    expect(prismaMock.show.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['show-old'] } },
      data: { isActive: false },
    });
    expect(result?.delisted).toBe(1);
  });

  it('stores the cover the feed attaches', async () => {
    await scrapeSource('municipalidad-lo-barnechea');

    expect(prismaMock.show.upsert.mock.calls[0][0].create.imageUrl).toBe(
      'https://example.cl/uploads/feria.jpeg'
    );
  });

  it('leaves alone a row that is a different date of the same title', async () => {
    prismaMock.show.findMany.mockImplementation(async (args: { where: Record<string, unknown> }) =>
      'startsAt' in args.where
        ? [{ ...OLD_ROW, startsAt: new Date('2099-12-26T15:00:00Z') }]
        : []
    );

    const result = await scrapeSource('municipalidad-lo-barnechea');

    expect(prismaMock.show.updateMany).not.toHaveBeenCalled();
    expect(result?.delisted).toBe(0);
  });
});
