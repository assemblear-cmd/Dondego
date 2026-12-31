import { beforeEach, describe, expect, it, vi } from 'vitest';

// Who gets an artist page, from the row in the database to the list.
//
// The rule that keeps a play or a planetarium session out reads the seller's
// own genre, and between the row and the rule the listing's `category` is
// replaced by ours. Tested on its own the rule passed; on the site it saw
// "concierto" everywhere, let everything through, and /artistas said Radiohead
// were playing at the planetarium. So these start from the row.

const rows = vi.hoisted(() => [] as Record<string, unknown>[]);

vi.mock('@/lib/prisma', () => ({
  prisma: {
    show: {
      findMany: async () => rows,
      findUnique: async ({ where }: { where: { id: string } }) =>
        rows.find((row) => row.id === where.id) ?? null,
    },
    event: { findMany: async () => [] },
  },
}));
// The data cache stores JSON, so what comes out has been through it.
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache:
    (load: (...args: unknown[]) => Promise<unknown>) =>
    async (...args: unknown[]) =>
      JSON.parse(JSON.stringify(await load(...args))),
}));

import { performerOf } from '@/lib/artists';
import { getArtist, getArtists } from '@/lib/data/artists';
import { getShowDetail } from '@/lib/data/shows';

const NOW = new Date('2026-12-25T12:00:00Z');

const TICKETPLUS = { name: 'Ticketplus Chile', slug: 'ticketplus-chile', categories: ['ticketera'] };
const PUNTOTICKET = {
  name: 'PuntoTicket',
  slug: 'puntoticket',
  categories: ['ticketera', 'plataforma-cultural'],
};

/** A row as the scrape stores it: 'teatro' is what it writes for "not stated". */
function row(
  id: string,
  title: string,
  startsAt: string,
  endsAt: string | null,
  seller: typeof TICKETPLUS = TICKETPLUS,
  category = 'teatro'
) {
  return {
    id,
    title,
    description: null,
    updatedAt: new Date('2026-12-25T06:00:00Z'),
    startsAt: new Date(startsAt),
    endsAt: endsAt ? new Date(endsAt) : null,
    venue: 'Santiago',
    category,
    categories: ['concierto'],
    priceText: null,
    priceCents: null,
    currency: 'CLP',
    sourceUrl: `https://seller.example/events/${id}`,
    imageUrl: null,
    isActive: true,
    theaterId: seller.slug,
    theater: { ...seller, website: null, eventSources: [], city: 'Santiago' },
  };
}

const KAROL_G = row(
  'karol',
  'Karol G - Viajando por el Mundo TropiTour',
  '2027-01-28T22:00:00Z',
  '2027-01-31T22:00:00Z',
  PUNTOTICKET,
  'Urbano'
);

async function names(): Promise<string[]> {
  return (await getArtists(NOW)).map((artist) => artist.name);
}

beforeEach(() => {
  rows.length = 0;
});

describe('who gets an artist page', () => {
  it('is not a planetarium session, a film or a play', async () => {
    rows.push(
      row('a', 'RADIOHEAD: IN RAINBOWS', '2027-01-09T19:00:00Z', '2027-02-27T19:00:00Z'),
      row('b', 'DE LA TIERRA AL UNIVERSO', '2027-01-06T18:00:00Z', '2027-02-28T18:00:00Z'),
      row('c', 'Duna: Parte Tres', '2026-12-12T17:00:00Z', '2027-01-05T17:00:00Z'),
      row('d', 'SIX', '2027-01-14T22:00:00Z', '2027-01-16T22:00:00Z')
    );
    expect(await names()).toEqual([]);
    expect(await getArtist('radiohead')).toBeNull();
  });

  it('is not a play on for two evenings, whichever hour the second begins', async () => {
    rows.push(
      row('a', 'CASTING LEAR', '2027-01-08T23:00:00Z', '2027-01-09T23:00:00Z'),
      row('b', 'Hamelin', '2027-01-13T22:00:00Z', '2027-01-14T20:00:00Z')
    );
    expect(await names()).toEqual([]);
  });

  it('is an act with one night, even one that ends the next day', async () => {
    rows.push(
      row('a', 'Los Mirlos', '2027-01-02T00:00:00Z', null),
      row('b', 'DJ Raff @ Galeria CIMA', '2027-01-09T02:00:00Z', '2027-01-09T15:00:00Z')
    );
    expect(await names()).toEqual(['DJ Raff', 'Los Mirlos']);
  });

  it('is an act with several nights when the seller says what kind of music', async () => {
    rows.push(
      KAROL_G,
      row('b', 'Manuel García', '2027-03-05T22:00:00Z', '2027-03-06T22:00:00Z', PUNTOTICKET, 'Música')
    );
    expect(await names()).toEqual(['Karol G', 'Manuel García']);
  });
});

describe('the performer on an event’s own page', () => {
  it('is named for an act and not for a production', async () => {
    rows.push(
      row('dome', 'HANS ZIMMER: INTERSTELLAR', '2027-01-10T19:00:00Z', '2027-02-28T19:00:00Z'),
      KAROL_G
    );
    const [session, nights] = await Promise.all([getShowDetail('dome'), getShowDetail('karol')]);
    expect(session?.title).toBe('HANS ZIMMER: INTERSTELLAR');
    expect(session && performerOf(session)).toBeNull();
    expect(nights && performerOf(nights)?.name).toBe('Karol G');
  });
});
