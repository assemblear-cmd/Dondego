import { beforeEach, describe, expect, it, vi } from 'vitest';

// Where an event in English turns up, from its row in the database to the page.
//
// Nothing is stored about the language, so these start from rows that say
// nothing about it either: the category has to appear by itself, next to what
// the event is and never in place of it.

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ shows: [] as Row[], events: [] as Row[], asked: [] as Row[] }));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    theater: { findMany: async () => [] },
    show: {
      findMany: async (query: Row) => {
        db.asked.push(query);
        return db.shows;
      },
    },
    event: { findMany: async () => db.events },
  },
}));
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache:
    (load: (...args: unknown[]) => Promise<unknown>) =>
    async (...args: unknown[]) =>
      JSON.parse(JSON.stringify(await load(...args))),
}));

import { getLandingShows } from '@/lib/data/landingShows';
import { searchListedShows } from '@/lib/data/shows';
import { listingBreadcrumbs } from '@/lib/landing-copy';
import { resolveLanding } from '@/lib/landings';
import { kindsOf } from '@/lib/taxonomy';

const TODAY = '2026-12-29';

function row(id: string, title: string, description: string, categories: string[]): Row {
  return {
    id,
    title,
    description,
    updatedAt: new Date('2026-12-29T06:00:00Z'),
    startsAt: new Date('2027-03-01T23:00:00Z'),
    endsAt: null,
    venue: 'Santiago',
    category: 'teatro',
    categories,
    priceText: null,
    priceCents: null,
    currency: 'CLP',
    sourceUrl: `https://example.cl/e/${id}`,
    imageUrl: null,
    theater: { name: 'Ticketplus', slug: 'ticketplus-chile', website: null, categories: ['ticketera'] },
  };
}

function organizerEvent(id: string, category: string, title: string, description: string): Row {
  return {
    id,
    title,
    description,
    startsAt: new Date('2027-03-02T23:00:00Z'),
    endsAt: null,
    venue: 'Café Literario',
    category,
    coverImage: 'https://example.cl/cover.jpg',
    isFree: true,
    ticketTypes: [],
    organization: null,
    organizer: { name: 'Club de lectura' },
  };
}

const FILM = row(
  'film',
  'Tigre de papel de James Gray en Sala K',
  'Tigre de papel (James Gray / 2026 / Estados Unidos / 115′)\n\nDos hermanos persiguen el sueño americano.',
  ['cine']
);
const DUBBED = row(
  'dubbed',
  'Avengers',
  'FICHA TÉCNICA\n\nTítulo original: Avengers\n\nPaís: Estados Unidos\n\n17,15hrs DOB',
  ['cine']
);
const TALK = row('talk', 'Queer and friends English talk', 'Conversación abierta.', ['charla']);
const SUMMIT = row(
  'summit',
  'Mining Electrification 2027',
  'The conference will take place in Santiago. Join us to learn how mines are run.',
  ['otros']
);
const PLAY = row('play', 'Feos', 'Obra en español, con subtítulos en inglés.', ['obra-de-teatro']);

const categoriesById = async () =>
  Object.fromEntries((await searchListedShows({})).map((show) => [show.id, show.categories]));

beforeEach(() => {
  db.shows = [FILM, DUBBED, TALK, SUMMIT, PLAY];
  db.events = [];
  db.asked = [];
});

describe('an event in English', () => {
  it('is listed as what it is first, and as in English last', async () => {
    expect(await categoriesById()).toEqual({
      film: ['cine', 'english'],
      dubbed: ['cine'],
      talk: ['charla', 'english'],
      // Nobody could say what kind it is; it keeps its place under "Otros".
      summit: ['otros', 'english'],
      play: ['obra-de-teatro'],
    });
  });

  it('is found by the category though no row carries it', async () => {
    const found = await searchListedShows({ category: 'english' });
    expect(found.map((show) => show.id).sort()).toEqual(['film', 'summit', 'talk']);
    // Asking the database for it would have come back empty.
    expect(JSON.stringify(db.asked[0].where)).not.toContain('english');
  });

  it('is on the /english page whatever kind it is', async () => {
    const listed = await getLandingShows(resolveLanding('english')!, TODAY);
    expect(listed.map((show) => show.id).sort()).toEqual(['film', 'summit', 'talk']);
  });

  it('leads back to its kind, and to /english only when the kind has no page', () => {
    const page = { name: 'Tigre de papel', path: '/shows/film' };
    expect(listingBreadcrumbs('es', ['cine', 'english'], page)[1].path).toBe('/cine');
    expect(listingBreadcrumbs('es', ['otros', 'english'], page)[1].path).toBe('/english');
  });
});

describe('an organizer who files an event as in English', () => {
  it('is taken at their word, and the kind is read off the event', async () => {
    db.shows = [];
    db.events = [
      organizerEvent('book', 'english', 'Charla sobre Jane Austen', 'Nos juntamos los jueves.'),
      organizerEvent('swap', 'english', 'Miércoles en el café', 'Nos juntamos a conversar.'),
    ];
    expect(await categoriesById()).toEqual({
      book: ['charla', 'english'],
      swap: ['otros', 'english'],
    });
  });

  it('does not have to: a talk that says it is in English is both', async () => {
    db.shows = [];
    db.events = [organizerEvent('book', 'charla', 'Jane Austen', 'Una charla en inglés.')];
    expect(await categoriesById()).toEqual({ book: ['charla', 'english'] });
  });
});

describe('kindsOf', () => {
  it('leaves the language out and the rest in order', () => {
    expect(kindsOf(['cine', 'festival', 'english'])).toEqual(['cine', 'festival']);
    expect(kindsOf(['english'])).toEqual([]);
  });
});
