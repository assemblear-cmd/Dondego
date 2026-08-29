import {
  EVENT_VIBES,
  buildVibeContext,
  countVibes,
  isEventVibe,
  showMatchesVibe,
  showVibes,
  type VibeShow,
} from '@/lib/event-vibes';

// The collections in lib/event-vibes.ts are the "what can I do tonight" menu:
// nothing about them is stored, so what an event belongs to is decided entirely
// by these rules. An event belongs to as many of them as fit at once.

// A Wednesday in the middle of Chilean winter — comfortably clear of both DST
// transitions, so every hour below means what it says in Santiago.
const NOW = new Date('2026-07-15T15:00:00-04:00');
const TONIGHT = new Date('2026-07-15T21:00:00-04:00');
const SATURDAY = new Date('2026-07-18T20:00:00-04:00');
const NEXT_MONTH = new Date('2026-08-10T20:00:00-04:00');

function show(overrides: Partial<VibeShow> & { id: string }): VibeShow {
  return {
    title: 'Un evento',
    startsAt: NEXT_MONTH,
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

function contextFor(
  shows: VibeShow[],
  preferences?: { preferredCategories: string[]; preferredVenues: string[] }
) {
  return buildVibeContext(shows, { now: NOW, preferences });
}

describe('an event belongs to every collection it fits', () => {
  it('files a cheap Saturday-night play under the date, the price and the company', () => {
    const play = show({
      id: 'play',
      title: 'Obra en dos actos',
      startsAt: SATURDAY,
      categories: ['obra-de-teatro'],
      priceCents: 6000,
    });

    expect(showVibes(play, contextFor([play]))).toEqual(
      expect.arrayContaining(['este-finde', 'menos-de-10000', 'para-una-cita', 'cerca-de-ti'])
    );
  });

  it('keeps a comedy night in both "with friends" and "date night"', () => {
    const standup = show({ id: 'standup', categories: ['comedia'] });
    const vibes = showVibes(standup, contextFor([standup]));

    expect(vibes).toContain('con-amigos');
    expect(vibes).toContain('para-una-cita');
  });
});

describe('when it is on', () => {
  it('puts tonight\'s show under both "hoy" and "esta noche"', () => {
    const gig = show({ id: 'gig', startsAt: TONIGHT });
    const ctx = contextFor([gig]);

    expect(showMatchesVibe(gig, 'hoy', ctx)).toBe(true);
    expect(showMatchesVibe(gig, 'esta-noche', ctx)).toBe(true);
  });

  it('leaves a matinee out of the evening', () => {
    const matinee = show({ id: 'matinee', startsAt: new Date('2026-07-15T12:00:00-04:00') });
    const ctx = contextFor([matinee]);

    expect(showMatchesVibe(matinee, 'hoy', ctx)).toBe(true);
    expect(showMatchesVibe(matinee, 'esta-noche', ctx)).toBe(false);
  });

  it('counts a run that covers today even though it started earlier', () => {
    const exhibition = show({
      id: 'exhibition',
      startsAt: new Date('2026-07-01T10:00:00-04:00'),
      endsAt: new Date('2026-07-30T20:00:00-04:00'),
    });

    expect(showMatchesVibe(exhibition, 'hoy', contextFor([exhibition]))).toBe(true);
  });

  it('reads the coming weekend from the context clock, not the real one', () => {
    const saturday = show({ id: 'saturday', startsAt: SATURDAY });
    const midweek = show({ id: 'midweek', startsAt: TONIGHT });
    const ctx = contextFor([saturday, midweek]);

    expect(showMatchesVibe(saturday, 'este-finde', ctx)).toBe(true);
    expect(showMatchesVibe(midweek, 'este-finde', ctx)).toBe(false);
  });
});

describe('what it costs', () => {
  it('takes free from the flag, from a zero price and from the source wording', () => {
    const flagged = show({ id: 'a', isFree: true, priceCents: null });
    const zero = show({ id: 'b', priceCents: 0 });
    const worded = show({ id: 'c', priceCents: null, priceText: 'Entrada liberada' });
    const ctx = contextFor([flagged, zero, worded]);

    for (const free of [flagged, zero, worded]) {
      expect(showMatchesVibe(free, 'gratis', ctx)).toBe(true);
      // Free is also under ten thousand pesos, and a reader who asked for cheap
      // would be puzzled to find the free night missing from it.
      expect(showMatchesVibe(free, 'menos-de-10000', ctx)).toBe(true);
    }
  });

  it('holds the ten-thousand line, and ignores prices in another currency', () => {
    const cheap = show({ id: 'cheap', priceCents: 9990 });
    const dear = show({ id: 'dear', priceCents: 12000 });
    const dollars = show({ id: 'dollars', priceCents: 500, currency: 'USD' });
    const ctx = contextFor([cheap, dear, dollars]);

    expect(showMatchesVibe(cheap, 'menos-de-10000', ctx)).toBe(true);
    expect(showMatchesVibe(dear, 'menos-de-10000', ctx)).toBe(false);
    expect(showMatchesVibe(dollars, 'menos-de-10000', ctx)).toBe(false);
  });

  it('does not read a price out of an unparsed label', () => {
    const vague = show({ id: 'vague', priceCents: null, priceText: 'Desde $8.000' });

    expect(showMatchesVibe(vague, 'menos-de-10000', contextFor([vague]))).toBe(false);
  });
});

describe('who it is for', () => {
  it('finds the kids in the title when the category missed them', () => {
    const puppets = show({
      id: 'puppets',
      title: 'Teatro de títeres',
      categories: ['obra-de-teatro'],
    });

    expect(showMatchesVibe(puppets, 'con-ninos', contextFor([puppets]))).toBe(true);
  });

  it('follows the reader\'s own picks for "para ti"', () => {
    const jazz = show({
      id: 'jazz',
      categories: ['concierto'],
      theater: { name: 'Club', slug: 'club-jazz' },
    });
    const talk = show({
      id: 'talk',
      categories: ['charla'],
      theater: { name: 'Sala', slug: 'sala-charlas' },
    });
    const ctx = contextFor([jazz, talk], {
      preferredCategories: ['concierto'],
      preferredVenues: [],
    });

    expect(showMatchesVibe(jazz, 'para-ti', ctx)).toBe(true);
    expect(showMatchesVibe(talk, 'para-ti', ctx)).toBe(false);
  });

  it('falls back to the catalogue\'s own shortlist when nobody has picked anything', () => {
    const poster = show({ id: 'poster', imageUrl: 'https://example.test/poster.jpg' });
    const bare = show({ id: 'bare' });
    const ctx = contextFor([poster, bare]);

    // Both fit inside the shortlist here; what matters is that an anonymous
    // reader gets a "para ti" at all rather than an empty collection.
    expect(showMatchesVibe(poster, 'para-ti', ctx)).toBe(true);
  });
});

describe('where it is', () => {
  it('drops the other-city listings the national platforms mix in', () => {
    const santiago = show({ id: 'santiago', title: 'Concierto en el Movistar Arena' });
    const coast = show({ id: 'coast', title: 'Festival en Viña del Mar' });
    const ctx = contextFor([santiago, coast]);

    expect(showMatchesVibe(santiago, 'cerca-de-ti', ctx)).toBe(true);
    expect(showMatchesVibe(coast, 'cerca-de-ti', ctx)).toBe(false);
  });

  it('drops a venue that is not in the city we list', () => {
    const other = show({ id: 'other', theater: { name: 'Teatro Regional', city: 'Concepción' } });

    expect(showMatchesVibe(other, 'cerca-de-ti', contextFor([other]))).toBe(false);
  });
});

describe('the collections read against the listing as a whole', () => {
  it('calls "different" whatever the month is not full of', () => {
    const usual = Array.from({ length: 8 }, (_, index) =>
      show({ id: `usual-${index}`, categories: ['obra-de-teatro'] })
    );
    const rare = show({ id: 'rare', categories: ['religion-espiritualidad'] });
    const ctx = contextFor([...usual, rare]);

    expect(showMatchesVibe(rare, 'algo-diferente', ctx)).toBe(true);
    expect(showMatchesVibe(usual[0], 'algo-diferente', ctx)).toBe(false);
  });

  it('marks a run about to close, and the last date of a run with several', () => {
    const closing = show({
      id: 'closing',
      title: 'Muestra que cierra',
      startsAt: TONIGHT,
      endsAt: new Date('2026-07-17T21:00:00-04:00'),
    });
    const firstNight = show({ id: 'first', title: 'Serie', startsAt: TONIGHT });
    const lastNight = show({
      id: 'last',
      title: 'Serie',
      startsAt: new Date('2026-07-17T21:00:00-04:00'),
    });
    const ctx = contextFor([closing, firstNight, lastNight]);

    expect(showMatchesVibe(closing, 'ultima-oportunidad', ctx)).toBe(true);
    expect(showMatchesVibe(lastNight, 'ultima-oportunidad', ctx)).toBe(true);
    expect(showMatchesVibe(firstNight, 'ultima-oportunidad', ctx)).toBe(false);
  });

  it('keeps "popular this week" inside the week', () => {
    const thisWeek = show({
      id: 'this-week',
      startsAt: TONIGHT,
      imageUrl: 'https://example.test/a.jpg',
    });
    const nextMonth = show({
      id: 'next-month',
      startsAt: NEXT_MONTH,
      imageUrl: 'https://example.test/b.jpg',
    });
    const ctx = contextFor([thisWeek, nextMonth]);

    expect(showMatchesVibe(thisWeek, 'popular-esta-semana', ctx)).toBe(true);
    expect(showMatchesVibe(nextMonth, 'popular-esta-semana', ctx)).toBe(false);
  });
});

describe('the menu the counts build', () => {
  it('keeps the curated order and drops what nothing fits', () => {
    const tonight = show({
      id: 'tonight',
      startsAt: TONIGHT,
      categories: ['concierto'],
      priceCents: 4000,
    });
    const counted = countVibes([tonight], contextFor([tonight]));
    const listed = counted.map((entry) => entry.vibe);

    expect(listed).toEqual(EVENT_VIBES.filter((vibe) => listed.includes(vibe)));
    expect(counted.every((entry) => entry.count > 0)).toBe(true);
    expect(listed).not.toContain('con-ninos');
  });

  it('reads a slug from a URL, and refuses anything else', () => {
    expect(isEventVibe('esta-noche')).toBe(true);
    expect(isEventVibe('obra-de-teatro')).toBe(false);
    expect(isEventVibe(undefined)).toBe(false);
  });
});
