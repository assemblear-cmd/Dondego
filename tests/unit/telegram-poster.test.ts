import { PHOTO_CAPTION_LIMIT } from '@/lib/telegram/client';
import {
  buildCaption,
  cleanDescription,
  formatPlace,
  truncate,
  type PosterEvent,
} from '@/lib/telegram/format';
import {
  REPEAT_COOLDOWN_DAYS,
  posterWeekendKeys,
  rankCandidates,
  scoreCandidate,
  titleKey,
} from '@/lib/telegram/poster';

// August 2026: the 15th is a Saturday, so the 21st is a Friday and the 22nd/23rd
// are that weekend's Saturday and Sunday.
const MONDAY = new Date('2026-08-17T16:00:00Z'); // 12:00 in Santiago
const BLANK = { ids: new Set<string>(), titles: new Set<string>() };

const LONG_ENOUGH =
  'Una descripción suficientemente larga como para pasar el filtro mínimo del agente.';

function ev(overrides: Partial<PosterEvent> & { id: string }): PosterEvent {
  return {
    source: 'show',
    title: `Event ${overrides.id}`,
    venue: 'Teatro Municipal',
    city: 'Santiago',
    startsAt: new Date('2026-08-22T23:00:00Z'),
    description: LONG_ENOUGH,
    imageUrl: 'https://example.test/poster.jpg',
    ticketUrl: `https://example.test/tickets/${overrides.id}`,
    priceText: '10.000 CLP',
    categories: ['obra-de-teatro'],
    ...overrides,
  };
}

describe('posterWeekendKeys', () => {
  it('points Monday–Thursday at the coming Friday–Sunday', () => {
    expect(posterWeekendKeys('2026-08-17')).toEqual({
      startKey: '2026-08-21',
      endKey: '2026-08-24',
    });
    expect(posterWeekendKeys('2026-08-20')).toEqual({
      startKey: '2026-08-21',
      endKey: '2026-08-24',
    });
  });

  it('keeps the weekend already under way on Friday, Saturday and Sunday', () => {
    for (const today of ['2026-08-21', '2026-08-22', '2026-08-23']) {
      expect(posterWeekendKeys(today)).toEqual({ startKey: '2026-08-21', endKey: '2026-08-24' });
    }
  });

  it('includes Friday, which the site-wide weekend window deliberately does not', () => {
    const { startKey, endKey } = posterWeekendKeys('2026-08-17');
    expect(startKey).toBe('2026-08-21'); // Friday
    expect(endKey).toBe('2026-08-24'); // exclusive Monday
  });
});

describe('scoreCandidate', () => {
  it('gives the weekend top priority', () => {
    const friday = scoreCandidate(
      ev({ id: 'f', startsAt: new Date('2026-08-21T23:00:00Z') }),
      MONDAY
    );
    const sunday = scoreCandidate(
      ev({ id: 's', startsAt: new Date('2026-08-23T20:00:00Z') }),
      MONDAY
    );
    expect(friday).toEqual({ priority: 0, isThisWeekend: true });
    expect(sunday).toEqual({ priority: 0, isThisWeekend: true });
  });

  it('ranks everything else by how soon it starts', () => {
    const today = scoreCandidate(
      ev({ id: 'a', startsAt: new Date('2026-08-17T23:00:00Z') }),
      MONDAY
    );
    const tuesday = scoreCandidate(
      ev({ id: 'b', startsAt: new Date('2026-08-18T23:00:00Z') }),
      MONDAY
    );
    const thursday = scoreCandidate(
      ev({ id: 'c', startsAt: new Date('2026-08-20T23:00:00Z') }),
      MONDAY
    );

    expect(today.priority).toBe(1);
    expect(tuesday.priority).toBe(2);
    expect(thursday.priority).toBe(4);
    expect(tuesday.isThisWeekend).toBe(false);
  });

  it('sinks undated rows below everything dated', () => {
    const undated = scoreCandidate(ev({ id: 'u', startsAt: null }), MONDAY);
    const faraway = scoreCandidate(
      ev({ id: 'v', startsAt: new Date('2026-10-01T23:00:00Z') }),
      MONDAY
    );
    expect(undated.priority).toBeGreaterThan(faraway.priority);
  });
});

describe('rankCandidates', () => {
  it('puts a weekend event ahead of one happening sooner', () => {
    const sooner = ev({ id: 'tue', startsAt: new Date('2026-08-18T23:00:00Z') });
    const weekend = ev({ id: 'sat', startsAt: new Date('2026-08-22T23:00:00Z') });

    const ranked = rankCandidates([sooner, weekend], MONDAY, BLANK);
    expect(ranked.map((c) => c.id)).toEqual(['sat', 'tue']);
    expect(ranked[0].isThisWeekend).toBe(true);
  });

  it('will not repost the same row inside the cooldown', () => {
    const posted = ev({ id: 'sat' });
    const other = ev({ id: 'other', startsAt: new Date('2026-08-22T23:30:00Z') });

    const ranked = rankCandidates([posted, other], MONDAY, {
      ids: new Set(['show:sat']),
      titles: new Set(),
    });
    expect(ranked.map((c) => c.id)).toEqual(['other']);
  });

  it('blocks a repeat by title even when the row is a different id', () => {
    // A re-scrape mints a new row for the same show; the id changes, the event
    // does not.
    const rescraped = ev({ id: 'new-id', title: 'Cumbre Del Rock Chileno' });

    const ranked = rankCandidates([rescraped], MONDAY, {
      ids: new Set(),
      titles: new Set([titleKey('cumbre del rock chileno')]),
    });
    expect(ranked).toHaveLength(0);
  });

  it('keeps only the nearest date of a multi-performance run', () => {
    const first = ev({ id: 'r1', title: 'Hamlet', startsAt: new Date('2026-08-21T23:00:00Z') });
    const second = ev({ id: 'r2', title: 'Hamlet', startsAt: new Date('2026-08-22T23:00:00Z') });
    const third = ev({ id: 'r3', title: 'HAMLET', startsAt: new Date('2026-08-23T23:00:00Z') });

    const ranked = rankCandidates([first, second, third], MONDAY, BLANK);
    expect(ranked.map((c) => c.id)).toEqual(['r1']);
  });

  it('drops anything it could not build a complete post from', () => {
    const noPoster = ev({ id: 'a', imageUrl: null });
    const noDescription = ev({ id: 'b', description: 'Muy corto.' });
    const venueHomepageOnly = ev({ id: 'c', ticketUrl: 'https://example.test' });
    const good = ev({ id: 'd' });

    const ranked = rankCandidates([noPoster, noDescription, venueHomepageOnly, good], MONDAY, BLANK);
    expect(ranked.map((c) => c.id)).toEqual(['d']);
  });

  it('prefers a ticketed DondeGO event over a scraped listing on the same day', () => {
    const scraped = ev({ id: 'scraped' });
    const native = ev({
      id: 'native',
      source: 'event',
      ticketUrl: 'https://dondego.cl/events/native',
    });

    const ranked = rankCandidates([scraped, native], MONDAY, BLANK);
    expect(ranked.map((c) => c.id)).toEqual(['native', 'scraped']);
  });

  it('holds the no-repeat window at a week', () => {
    expect(REPEAT_COOLDOWN_DAYS).toBe(7);
  });
});

describe('buildCaption', () => {
  it('carries every required field', () => {
    const caption = buildCaption(
      ev({ id: 'x', title: 'Concierto de Verano', venue: 'Teatro Caupolicán' })
    );

    expect(caption).toContain('Concierto de Verano');
    expect(caption).toContain('Teatro Caupolicán');
    expect(caption).toContain('https://example.test/tickets/x');
    expect(caption).toContain('Una descripción');
    expect(caption).toContain('Comprar entradas');
  });

  it('announces no hour for a listing whose source printed none', () => {
    // Santiago midnight means the source gave a date and nothing else; the
    // channel must not turn that into a showtime. −03 here, summer time.
    const caption = buildCaption(
      ev({ id: 'mid', source: 'show', startsAt: new Date('2026-12-18T03:00:00.000Z') })
    );

    expect(caption).toContain('viernes, 18 de diciembre');
    expect(caption).not.toContain('00:00');
  });

  it('keeps the hour an organizer chose, midnight included', () => {
    const caption = buildCaption(
      ev({ id: 'own', source: 'event', startsAt: new Date('2026-12-18T03:00:00.000Z') })
    );

    expect(caption).toContain('viernes, 18 de diciembre · 00:00');
  });

  it('keeps a real showtime', () => {
    const caption = buildCaption(
      ev({ id: 'eve', source: 'show', startsAt: new Date('2026-08-22T23:30:00.000Z') })
    );

    expect(caption).toContain('sábado, 22 de agosto · 19:30');
  });

  it('stays inside the Telegram caption limit however long the description is', () => {
    const caption = buildCaption(ev({ id: 'y', description: 'Palabra '.repeat(600) }));

    expect(caption.length).toBeLessThanOrEqual(PHOTO_CAPTION_LIMIT);
    expect(caption).toContain('https://example.test/tickets/y');
  });

  it('escapes markup so a scraped title cannot break the HTML', () => {
    const caption = buildCaption(ev({ id: 'z', title: 'Rock & <b>Roll</b>' }));

    expect(caption).toContain('Rock &amp; &lt;b&gt;Roll&lt;/b&gt;');
    expect(caption).not.toContain('<b>Roll</b>');
  });

  it('banners the weekend and says so only then', () => {
    expect(buildCaption(ev({ id: 'w' }), { isThisWeekend: true })).toContain('ESTE FIN DE SEMANA');
    expect(buildCaption(ev({ id: 'w' }), { isThisWeekend: false })).not.toContain(
      'ESTE FIN DE SEMANA'
    );
  });

  it('calls a free entry a reservation rather than a purchase', () => {
    const caption = buildCaption(ev({ id: 'free', priceText: '0 CLP' }));
    expect(caption).toContain('Entrada liberada');
    expect(caption).toContain('Reservar entrada');
  });

  it('omits an unknown price instead of printing a placeholder', () => {
    const caption = buildCaption(ev({ id: 'q', priceText: null }));
    expect(caption).toContain('Entradas e información');
    expect(caption).not.toContain('🎟');
  });
});

describe('formatPlace', () => {
  it('joins venue and city, and does not repeat the city', () => {
    expect(formatPlace(ev({ id: 'a', venue: 'GAM', city: 'Santiago' }))).toBe('GAM, Santiago');
    expect(formatPlace(ev({ id: 'b', venue: 'Teatro Santiago', city: 'Santiago' }))).toBe(
      'Teatro Santiago'
    );
    expect(formatPlace(ev({ id: 'c', venue: null, city: 'Santiago' }))).toBe('Santiago');
  });
});

describe('cleanDescription', () => {
  it('flattens scraped markup and entities into one paragraph', () => {
    expect(cleanDescription('<p>Una obra</p><br/>  de   teatro &amp; danza')).toBe(
      'Una obra de teatro & danza'
    );
    expect(cleanDescription(null)).toBe('');
  });
});

describe('truncate', () => {
  it('leaves text that already fits', () => {
    expect(truncate('corto', 20)).toBe('corto');
  });

  it('prefers a sentence end when one falls late enough', () => {
    expect(truncate('Primera frase larga que ocupa espacio. Segunda frase.', 45)).toBe(
      'Primera frase larga que ocupa espacio.'
    );
  });

  it('ignores a sentence end so early it would throw the paragraph away', () => {
    // The break after "frase." sits at character 13 of a 30-character budget;
    // cutting there would waste more than half the room.
    expect(truncate('Primera frase. Segunda frase que ya no cabe.', 30)).toBe(
      'Primera frase. Segunda frase…'
    );
  });

  it('falls back to a word boundary with an ellipsis', () => {
    expect(truncate('palabra '.repeat(20), 30)).toMatch(/…$/);
    expect(truncate('palabra '.repeat(20), 30).length).toBeLessThanOrEqual(31);
  });
});
