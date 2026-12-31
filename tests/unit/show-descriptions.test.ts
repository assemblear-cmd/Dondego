import { beforeEach, describe, expect, it, vi } from 'vitest';

// What the listings read from the database, and what they no longer do.
//
// A description is most of a row and no listing prints it; it only says what a
// show is. These hold both halves: the text is not asked for twice, and a show
// is still filed by it.

type Row = Record<string, unknown> & { id: string; description: string | null; updatedAt: Date };
type Query = { where?: { id?: { in?: string[] } }; select: Record<string, unknown> };
const db = vi.hoisted(() => ({ shows: [] as Row[], asked: [] as Query[], between: () => {} }));

// Answers the way Prisma does: the rows asked for, with the columns asked for.
vi.mock('@/lib/prisma', () => ({
  prisma: {
    theater: { findMany: async () => [] },
    event: { findMany: async () => [] },
    show: {
      findMany: async (query: Query) => {
        db.asked.push(query);
        const ids = query.where?.id?.in;
        const rows = db.shows
          .filter((row) => !ids || ids.includes(row.id))
          .map((row) =>
            Object.fromEntries(Object.keys(query.select).map((column) => [column, row[column]]))
          );
        if (!ids) db.between();
        return rows;
      },
    },
  },
}));
// No cache at all, so that every call here is a listing loaded anew.
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache: (load: unknown) => load,
}));

import {
  MAX_KEPT_DESCRIPTIONS,
  clearKeptDescriptions,
  withDescriptions,
} from '@/lib/data/showDescriptions';
import {
  getAllUpcomingShows,
  getCalendarShows,
  getShowsForDate,
  getUpcomingShows,
  getWeekendShows,
  searchListedShows,
} from '@/lib/data/shows';

const WRITTEN = new Date('2026-12-28T06:00:00Z');
const REWRITTEN = new Date('2026-12-29T06:00:00Z');
// Says two things that no other column does: a film, and one in English.
const FILM_CREDITS = 'FICHA TÉCNICA\n\nTítulo original: Paper Tiger\n\nPaís: Estados Unidos';

function row(id: string, description: string | null, updatedAt = WRITTEN): Row {
  return {
    id,
    title: `Función ${id}`,
    description,
    updatedAt,
    startsAt: new Date('2027-03-01T23:00:00Z'),
    endsAt: null,
    venue: 'Santiago',
    category: 'teatro',
    categories: ['obra-de-teatro'],
    priceText: null,
    priceCents: null,
    currency: 'CLP',
    sourceUrl: `https://example.cl/e/${id}`,
    imageUrl: null,
    theater: { name: 'Sala', slug: 'sala', website: null, categories: ['teatro'] },
  };
}

/** The ids whose description was asked for, one list per query. */
const descriptionsRead = () =>
  db.asked.filter((query) => query.select.description).map((query) => query.where?.id?.in);

beforeEach(() => {
  clearKeptDescriptions();
  db.shows = [row('film', FILM_CREDITS), row('play', 'Una obra en dos actos.')];
  db.asked = [];
  db.between = () => {};
});

describe('a listing', () => {
  it.each([
    ['the homepage', () => getUpcomingShows()],
    ['the whole catalogue', () => getAllUpcomingShows()],
    ['the calendar', () => getCalendarShows()],
    ['the weekend', () => getWeekendShows()],
    ['a day', () => getShowsForDate('2027-03-01')],
    ['the search', () => searchListedShows({})],
  ])('reads each description once, however often it is loaded: %s', async (_name, load) => {
    const first = await load();
    expect(descriptionsRead()).toEqual([['film', 'play']]);

    db.asked = [];
    expect(await load()).toEqual(first);
    expect(db.asked).toHaveLength(1);
    expect(descriptionsRead()).toEqual([]);
  });

  it('shares them with the others', async () => {
    await getCalendarShows();
    db.asked = [];
    await getShowsForDate('2027-03-01');
    await getAllUpcomingShows();
    expect(descriptionsRead()).toEqual([]);
  });

  it('still files a show by its description, the second time as the first', async () => {
    for (let load = 0; load < 2; load += 1) {
      const listed = await getAllUpcomingShows();
      expect(Object.fromEntries(listed.map((show) => [show.id, show.categories]))).toEqual({
        film: ['cine', 'english'],
        play: ['obra-de-teatro'],
      });
    }
  });

  it('reads one again when its row is written again, and only that one', async () => {
    await getAllUpcomingShows();
    db.asked = [];
    db.shows[1] = row('play', FILM_CREDITS, REWRITTEN);

    const listed = await getAllUpcomingShows();
    expect(descriptionsRead()).toEqual([['play']]);
    expect(listed.find((show) => show.id === 'play')?.categories).toEqual(['cine', 'english']);
  });

  it('hands on neither the description nor the date that stood in for it', async () => {
    for (const show of await getAllUpcomingShows()) {
      expect(show).not.toHaveProperty('description');
      expect(show).not.toHaveProperty('updatedAt');
    }
  });
});

describe('withDescriptions', () => {
  it('asks nothing for no rows', async () => {
    expect(await withDescriptions([])).toEqual([]);
    expect(db.asked).toEqual([]);
  });

  it('knows the text it read is newer than the listing, when it is', async () => {
    // Written between the listing's query and the one for the descriptions.
    db.between = () => {
      db.shows[1] = row('play', 'Ahora en tres actos.', REWRITTEN);
    };
    await getAllUpcomingShows();
    db.between = () => {};
    db.asked = [];

    await getAllUpcomingShows();
    expect(descriptionsRead()).toEqual([]);
  });

  it('has nothing to say of a row that was deleted meanwhile', async () => {
    const gone = { id: 'gone', updatedAt: WRITTEN };
    expect(await withDescriptions([gone])).toEqual([{ id: 'gone', description: null }]);
  });

  it('answers in full even when it cannot keep everything, and drops the oldest', async () => {
    db.shows = Array.from({ length: MAX_KEPT_DESCRIPTIONS + 1 }, (_, i) => row(`${i}`, `texto ${i}`));
    const asked = db.shows.map(({ id, updatedAt }) => ({ id, updatedAt }));

    const answered = await withDescriptions(asked);
    expect(answered[0]).toEqual({ id: '0', description: 'texto 0' });
    expect(answered.at(-1)?.description).toBe(`texto ${MAX_KEPT_DESCRIPTIONS}`);

    db.asked = [];
    await withDescriptions([asked[1], asked[0]]);
    expect(descriptionsRead()).toEqual([['0']]);
  });
});
