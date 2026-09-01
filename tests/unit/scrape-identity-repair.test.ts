import { scrapeSource } from '@/lib/scrapers';

// The duplicate that reached the calendar was not a hole in the identity rule —
// `canonicalExternalId` had read the two Casenave hrefs as one page since 31
// August. It was the ordering: the repair that applies that rule to stored rows
// ran one line below `fetchShows`, and tmlascondes.cl was answering the cron
// with 403. Every pass threw before reaching it, so seven concerts stayed
// doubled while the venue kept the door shut. See src/lib/scrapers/externalId.ts.

const THEATER = {
  id: 'theater-1',
  slug: 'municipal-las-condes',
  name: 'Teatro Municipal de Las Condes',
  adapter: 'lascondes',
  website: 'https://www.tmlascondes.cl',
  eventSources: ['https://www.tmlascondes.cl/estrenos/'],
  categories: [] as string[],
  isActive: true,
};

/** The two rows one concert had: the old www href, and today's bare one. */
const STORED = [
  {
    id: 'show-www',
    externalId: 'https://www.tmlascondes.cl/gustavo-casenave/',
    firstSeenAt: new Date('2026-08-27T16:10:29Z'),
    lastSeenAt: new Date('2026-08-28T06:59:35Z'),
  },
  {
    id: 'show-bare',
    externalId: 'https://tmlascondes.cl/gustavo-casenave/',
    firstSeenAt: new Date('2026-08-29T20:06:29Z'),
    lastSeenAt: new Date('2026-08-29T20:06:29Z'),
  },
];

// `vi.hoisted`: the mock factory below is lifted above the imports, so the
// doubles have to exist up there with it.
const prismaMock = vi.hoisted(() => ({
  theater: { findFirst: vi.fn(), update: vi.fn() },
  show: { findMany: vi.fn(), deleteMany: vi.fn(), update: vi.fn(), upsert: vi.fn() },
}));

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }));

vi.mock('@/lib/scrapers/http', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/scrapers/http')>()),
  // What production actually returns for this venue.
  fetchText: vi.fn(async (url: string) => {
    throw new Error(`HTTP 403 fetching ${url}`);
  }),
}));

describe('scrapeSource — identity repair', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.theater.findFirst.mockResolvedValue(THEATER);
    prismaMock.theater.update.mockResolvedValue(THEATER);
    prismaMock.show.findMany.mockResolvedValue(STORED);
    prismaMock.show.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.show.update.mockResolvedValue({});
  });

  it('merges two rows that address one page even when the source answers 403', async () => {
    const result = await scrapeSource('municipal-las-condes');

    expect(result?.ok).toBe(false);
    expect(result?.error).toContain('403');

    // The copy the venue confirmed most recently survives; the other goes.
    expect(prismaMock.show.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['show-www'] } },
    });
    // And it takes the canonical id, keeping the earlier first sighting.
    expect(prismaMock.show.update).toHaveBeenCalledWith({
      where: { id: 'show-bare' },
      data: {
        externalId: 'https://tmlascondes.cl/gustavo-casenave',
        firstSeenAt: STORED[0].firstSeenAt,
      },
    });
  });

  it('writes nothing when the venue has no two rows to merge', async () => {
    prismaMock.show.findMany.mockResolvedValue([
      { ...STORED[1], externalId: 'https://tmlascondes.cl/gustavo-casenave' },
    ]);

    await scrapeSource('municipal-las-condes');

    expect(prismaMock.show.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.show.update).not.toHaveBeenCalled();
  });
});
