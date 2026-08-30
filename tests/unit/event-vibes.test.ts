import {
  EVENT_VIBES,
  countVibes,
  isEventVibe,
  showMatchesVibe,
  showVibes,
  type VibeShow,
} from '@/lib/event-vibes';

// The collections in lib/event-vibes.ts are the "what kind of evening is this"
// menu: nothing about them is stored, so what an event belongs to is decided
// entirely by these rules. An event belongs to as many of them as fit at once.

const SATURDAY = new Date('2026-07-18T20:00:00-04:00');

function show(overrides: Partial<VibeShow> & { id: string }): VibeShow {
  return {
    title: 'Un evento',
    startsAt: SATURDAY,
    categories: ['obra-de-teatro'],
    priceCents: 15000,
    priceText: null,
    currency: 'CLP',
    imageUrl: null,
    venue: 'Sala principal',
    theater: {
      name: 'Teatro Ejemplo',
      slug: 'teatro-ejemplo',
      city: 'Santiago',
      categories: ['teatro'],
    },
    ...overrides,
  };
}

describe('an event belongs to every collection it fits', () => {
  it('files a cheap play under both the price and the date night', () => {
    const play = show({
      id: 'play',
      title: 'Obra en dos actos',
      categories: ['obra-de-teatro'],
      priceCents: 6000,
    });

    expect(showVibes(play)).toEqual(expect.arrayContaining(['menos-de-10000', 'cita-perfecta']));
  });

  it('keeps a tasting in both "gastronomía" and "cita perfecta"', () => {
    const tasting = show({ id: 'tasting', categories: ['gastronomia'] });
    const vibes = showVibes(tasting);

    expect(vibes).toContain('gastronomia');
    expect(vibes).toContain('cita-perfecta');
  });

  it('files an exhibition under both the thinking and the date night', () => {
    const exhibition = show({ id: 'exhibition', categories: ['exposicion'] });
    const vibes = showVibes(exhibition);

    expect(vibes).toContain('intelectual');
    expect(vibes).toContain('cita-perfecta');
  });
});

describe('what it costs', () => {
  it('takes free from the flag, from a zero price and from the source wording', () => {
    const flagged = show({ id: 'a', isFree: true, priceCents: null });
    const zero = show({ id: 'b', priceCents: 0 });
    const worded = show({ id: 'c', priceCents: null, priceText: 'Entrada liberada' });

    for (const free of [flagged, zero, worded]) {
      expect(showMatchesVibe(free, 'gratis')).toBe(true);
      // Free is also under ten thousand pesos, and a reader who asked for cheap
      // would be puzzled to find the free night missing from it.
      expect(showMatchesVibe(free, 'menos-de-10000')).toBe(true);
    }
  });

  it('holds the ten-thousand line, and ignores prices in another currency', () => {
    const cheap = show({ id: 'cheap', priceCents: 9990 });
    const dear = show({ id: 'dear', priceCents: 12000 });
    const dollars = show({ id: 'dollars', priceCents: 500, currency: 'USD' });

    expect(showMatchesVibe(cheap, 'menos-de-10000')).toBe(true);
    expect(showMatchesVibe(dear, 'menos-de-10000')).toBe(false);
    expect(showMatchesVibe(dollars, 'menos-de-10000')).toBe(false);
  });

  it('does not read a price out of an unparsed label', () => {
    const vague = show({ id: 'vague', priceCents: null, priceText: 'Desde $8.000' });

    expect(showMatchesVibe(vague, 'menos-de-10000')).toBe(false);
  });
});

describe('who it is for', () => {
  it('finds the kids in the title when the category missed them', () => {
    const puppets = show({
      id: 'puppets',
      title: 'Teatro de títeres',
      categories: ['obra-de-teatro'],
    });

    expect(showMatchesVibe(puppets, 'con-ninos')).toBe(true);
  });

  it('finds the table in the title when the category missed it', () => {
    const dinner = show({
      id: 'dinner',
      title: 'Cena con maridaje de vinos',
      categories: ['otros'],
    });

    expect(showMatchesVibe(dinner, 'gastronomia')).toBe(true);
  });

  it('keeps a club night out of the date night and out of the thinking', () => {
    const party = show({ id: 'party', categories: ['fiesta-y-vida-nocturna'] });

    expect(showMatchesVibe(party, 'cita-perfecta')).toBe(false);
    expect(showMatchesVibe(party, 'intelectual')).toBe(false);
  });

  it('reads a talk and a workshop as the thinking collection', () => {
    const talk = show({ id: 'talk', categories: ['charla'] });
    const workshop = show({ id: 'workshop', categories: ['curso-taller'] });

    expect(showMatchesVibe(talk, 'intelectual')).toBe(true);
    expect(showMatchesVibe(workshop, 'intelectual')).toBe(true);
  });
});

describe('the menu the counts build', () => {
  it('keeps the curated order and drops what nothing fits', () => {
    const gig = show({ id: 'gig', categories: ['concierto'], priceCents: 4000 });
    const counted = countVibes([gig]);
    const listed = counted.map((entry) => entry.vibe);

    expect(listed).toEqual(EVENT_VIBES.filter((vibe) => listed.includes(vibe)));
    expect(counted.every((entry) => entry.count > 0)).toBe(true);
    expect(listed).not.toContain('con-ninos');
  });

  it('reads a slug from a URL, and refuses anything else', () => {
    expect(isEventVibe('cita-perfecta')).toBe(true);
    // A retired collection is no longer a slug this page will answer to.
    expect(isEventVibe('esta-noche')).toBe(false);
    expect(isEventVibe('obra-de-teatro')).toBe(false);
    expect(isEventVibe(undefined)).toBe(false);
  });
});
