import { describe, expect, it } from 'vitest';
import { eventIdentityKeys, selectMosaicEvents, type MosaicEvent } from '@/lib/mosaic';

function event(overrides: Partial<MosaicEvent> & { id: string }): MosaicEvent {
  return {
    title: `Event ${overrides.id}`,
    imageUrl: null,
    categories: ['otros'],
    ...overrides,
  };
}

// The pair that started this: one run, two listings, filed under two different
// categories, so the mosaic gave each of them a tile of its own.
const laSoleTeatro = event({
  id: '1',
  title: 'La Sole @ Teatro Nescafé de las Artes',
  imageUrl: 'https://images.example/artists/10362182/huge_avatar',
  categories: ['obra-de-teatro'],
});
const laSolePalermo = event({
  id: '2',
  title: 'La Sole @ Palermo Café',
  imageUrl: 'https://images.example/artists/10362182/huge_avatar',
  categories: ['otros'],
});

describe('eventIdentityKeys', () => {
  it('matches two nights of the same run on the billing above the venue', () => {
    const shared = eventIdentityKeys({ ...laSoleTeatro, imageUrl: null }).filter((key) =>
      eventIdentityKeys({ ...laSolePalermo, imageUrl: null }).includes(key)
    );
    expect(shared).toContain('billing:la sole');
  });

  it('matches the same poster under two different titles', () => {
    const a = event({ id: '1', title: 'Something', imageUrl: 'https://images.example/a.jpg' });
    const b = event({ id: '2', title: 'Something Else', imageUrl: 'https://images.example/a.jpg' });
    expect(eventIdentityKeys(a).some((key) => eventIdentityKeys(b).includes(key))).toBe(true);
  });

  it('ignores case and accents in the title', () => {
    const a = event({ id: '1', title: 'Exposición: La Veta' });
    const b = event({ id: '2', title: 'EXPOSICION LA VETA' });
    expect(eventIdentityKeys(a).some((key) => eventIdentityKeys(b).includes(key))).toBe(true);
  });

  it('keeps two genuinely different events apart', () => {
    const a = event({ id: '1', title: 'Tormenta', imageUrl: 'https://images.example/a.jpg' });
    const b = event({ id: '2', title: 'Sirenas', imageUrl: 'https://images.example/b.jpg' });
    expect(eventIdentityKeys(a).some((key) => eventIdentityKeys(b).includes(key))).toBe(false);
  });
});

describe('selectMosaicEvents', () => {
  it('shows one run once, even when its listings sit in different categories', () => {
    const picked = selectMosaicEvents(
      [laSoleTeatro, laSolePalermo, event({ id: '3', title: 'Sirenas', categories: ['exposicion'] })],
      { limit: 8 }
    );

    expect(picked.map((show) => show.id)).toEqual(['1', '3']);
  });

  it('gives every tile a category no other tile has', () => {
    const picked = selectMosaicEvents(
      [
        event({ id: '1', categories: ['concierto'] }),
        event({ id: '2', categories: ['concierto'] }),
        event({ id: '3', categories: ['exposicion'] }),
      ],
      { limit: 2 }
    );

    expect(picked.map((show) => show.id)).toEqual(['1', '3']);
  });

  it('spends every category a multi-category event claims', () => {
    const items = [
      event({ id: '1', categories: ['festival', 'charla'] }),
      event({ id: '2', categories: ['charla'] }),
      event({ id: '3', categories: ['cine'] }),
    ];

    // The `charla` half of tile 1 is spent, so tile 2 waits behind the event
    // that still brings a category of its own.
    expect(selectMosaicEvents(items, { limit: 2 }).map((show) => show.id)).toEqual(['1', '3']);
    expect(selectMosaicEvents(items, { limit: 3 }).map((show) => show.id)).toEqual(['1', '3', '2']);
  });

  it('fills the block rather than leaving holes when the categories run out', () => {
    const picked = selectMosaicEvents(
      [
        event({ id: '1', categories: ['otros'] }),
        event({ id: '2', categories: ['otros'] }),
        event({ id: '3', categories: ['otros'] }),
      ],
      { limit: 3 }
    );

    // Every tile is still a different event — that is the part that has to hold.
    expect(picked.map((show) => show.id)).toEqual(['1', '2', '3']);
  });

  it('prefers the leftover that overlaps what is on screen the least', () => {
    const picked = selectMosaicEvents(
      [
        event({ id: '1', categories: ['concierto'] }),
        event({ id: '2', categories: ['exposicion'] }),
        event({ id: '3', categories: ['concierto', 'exposicion'] }),
        event({ id: '4', categories: ['concierto'] }),
      ],
      { limit: 3 }
    );

    expect(picked.map((show) => show.id)).toEqual(['1', '2', '4']);
  });

  it('does not repeat an event or a category the page already spent', () => {
    const items = [
      laSolePalermo,
      event({ id: '4', categories: ['exposicion'] }),
      event({ id: '5', categories: ['cine'] }),
    ];
    const taken = [laSoleTeatro, event({ id: '9', categories: ['exposicion'] })];

    // The mosaic above took `exposicion` and the other night of the same run,
    // so the one event with something new to say leads.
    expect(selectMosaicEvents(items, { limit: 1, taken }).map((show) => show.id)).toEqual(['5']);
    // A second tile has to reuse a category — but never an event already on the
    // page, however many slots are left to fill.
    expect(selectMosaicEvents(items, { limit: 3, taken }).map((show) => show.id)).toEqual([
      '5',
      '4',
    ]);
  });

  it('does not take two events for the same kind because both are in English', () => {
    const picked = selectMosaicEvents(
      [
        event({ id: '1', categories: ['cine', 'english'] }),
        event({ id: '2', categories: ['cine'] }),
        event({ id: '3', categories: ['charla', 'english'] }),
      ],
      { limit: 2 }
    );

    expect(picked.map((show) => show.id)).toEqual(['1', '3']);
  });

  it('treats a listing with no category at all as one more `otros`', () => {
    const picked = selectMosaicEvents(
      [event({ id: '1', categories: [] }), event({ id: '2', categories: ['otros'] })],
      { limit: 1 }
    );

    expect(picked.map((show) => show.id)).toEqual(['1']);
  });

  it('stops at the limit', () => {
    const many = Array.from({ length: 20 }, (_, i) => event({ id: String(i) }));
    expect(selectMosaicEvents(many, { limit: 8 })).toHaveLength(8);
  });
});
