import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NEW_YEAR_EVENTS, SELECTION } from '../../prisma/newYearEvents';
import { newYearRow } from '../../prisma/newYearRow';
import { renderableCoverImage } from '@/lib/cover-image';
import { hasDirectLink } from '@/lib/data/showQuery';
import {
  distinctNewYearEvents,
  isNewYearEvent,
  isNewYearSeason,
  newYearMosaic,
  newYearNight,
  withNewYearCovers,
} from '@/lib/new-year';

// Santiago is UTC−3 in summer.
const at = (local: string) => new Date(`${local}:00-03:00`);
const night = newYearNight(at('2026-12-31T20:00'));

const show = (over: Partial<Parameters<typeof isNewYearEvent>[0]> = {}) => ({
  title: 'Una fiesta',
  startsAt: at('2026-12-31T23:00') as Date | null,
  endsAt: null as Date | null,
  venue: 'Un club' as string | null,
  categories: ['fiesta-y-vida-nocturna'] as string[],
  ...over,
});

describe('newYearNight', () => {
  it('runs from the evening of the 31st to noon on the 1st, in Santiago', () => {
    expect(night).toEqual({
      eveKey: '2026-12-31',
      year: 2027,
      start: at('2026-12-31T18:00'),
      end: at('2027-01-01T12:00'),
    });
  });

  it('is still last night until noon, and then the next one', () => {
    expect(newYearNight(at('2027-01-01T11:59')).year).toBe(2027);
    expect(newYearNight(at('2027-01-01T12:00')).year).toBe(2028);
  });
});

describe('isNewYearSeason', () => {
  it('opens in mid-December and closes with the night', () => {
    expect(isNewYearSeason(at('2026-12-14T23:59'))).toBe(false);
    expect(isNewYearSeason(at('2026-12-15T00:00'))).toBe(true);
    expect(isNewYearSeason(at('2027-01-01T11:00'))).toBe(true);
    expect(isNewYearSeason(at('2027-01-01T12:00'))).toBe(false);
    expect(isNewYearSeason(at('2027-06-01T12:00'))).toBe(false);
  });
});

describe('isNewYearEvent', () => {
  it('takes the evening of the 31st and the small hours of the 1st', () => {
    expect(isNewYearEvent(show(), night)).toBe(true);
    expect(isNewYearEvent(show({ startsAt: at('2027-01-01T01:00') }), night)).toBe(true);
    expect(isNewYearEvent(show({ startsAt: at('2027-01-01T07:00') }), night)).toBe(true);
  });

  it('leaves out the afternoon of the 31st and the evening of the 1st', () => {
    expect(isNewYearEvent(show({ startsAt: at('2026-12-31T11:00') }), night)).toBe(false);
    expect(isNewYearEvent(show({ startsAt: at('2027-01-01T23:00') }), night)).toBe(false);
    expect(isNewYearEvent(show({ startsAt: null }), night)).toBe(false);
  });

  it('leaves out what is not a night out: a season ticket stamped with the date', () => {
    const pass = show({ title: 'Abono 2027', categories: ['deporte'] });
    expect(isNewYearEvent(pass, night)).toBe(false);
    expect(isNewYearEvent({ ...pass, title: 'Corrida de Año Nuevo' }, night)).toBe(true);
  });

  it('leaves out a party with nothing left on sale', () => {
    const soldOut = show({ title: 'ALTITUD 2027' });
    expect(isNewYearEvent(soldOut, night)).toBe(true);
    const sourceUrl = 'https://ticketplus.cl/events/ALTITUD-2027';
    expect(isNewYearEvent({ ...soldOut, sourceUrl }, night)).toBe(false);
  });

  it('leaves out a run of weeks, and keeps a party with a day too many', () => {
    expect(isNewYearEvent(show({ endsAt: at('2027-01-20T23:00') }), night)).toBe(false);
    expect(isNewYearEvent(show({ endsAt: at('2027-01-02T04:00') }), night)).toBe(true);
  });

  it('reads a bare date: the 31st is the night, the 1st only when it says so', () => {
    expect(isNewYearEvent(show({ startsAt: at('2026-12-31T00:00') }), night)).toBe(true);
    const first = at('2027-01-01T00:00');
    expect(isNewYearEvent(show({ title: 'White Party', startsAt: first }), night)).toBe(false);
    expect(isNewYearEvent(show({ title: 'AÑO NUEVO SUBTE', startsAt: first }), night)).toBe(true);
  });
});

describe('distinctNewYearEvents', () => {
  it('keeps the first of two rows about one event', () => {
    const fresh = show({ title: 'Los Mirlos', venue: 'Teatro Coliseo' });
    const stale = show({ title: 'Los Mirlos', venue: 'Teatro Coliseo ' });
    expect(distinctNewYearEvents([fresh, stale])).toEqual([fresh]);
  });

  it('keeps two parties with one name in two places', () => {
    const shows = [show({ venue: 'Uno' }), show({ venue: 'Dos' })];
    expect(distinctNewYearEvents(shows)).toHaveLength(2);
  });

  it('drops an index\'s "Act @ Venue" when the act is already listed', () => {
    const ticketed = show({ title: 'Anyma', venue: 'Espacio Riesco - Huechuraba' });
    const indexed = show({ title: 'Anyma @ Espacio Riesco' });
    const alone = show({ title: 'Otro @ Otra Parte' });
    expect(distinctNewYearEvents([indexed, ticketed, alone])).toEqual([ticketed, alone]);
  });
});

describe('newYearMosaic', () => {
  const tile = (title: string, hour: string, imageUrl: string | null, category = 'gastronomia') => ({
    ...show({ title, startsAt: at(`2026-12-31T${hour}`), categories: [category] }),
    imageUrl,
  });

  it('gives every tile a picture that exists, and never replaces a real poster', () => {
    const mosaic = newYearMosaic([
      tile('A', '22:00', 'https://example.com/a.jpg'),
      tile('Cena', '20:00', null),
      tile('Torre Entel', '19:30', null, 'festival'),
      tile('Rooftop', '23:00', null, 'fiesta-y-vida-nocturna'),
      tile('Club', '23:30', null, 'fiesta-y-vida-nocturna'),
      tile('Otro club', '23:40', null, 'fiesta-y-vida-nocturna'),
      tile('Banda', '23:50', null, 'concierto'),
    ], night);
    expect(mosaic).toHaveLength(7);
    expect(mosaic[0].imageUrl).toBe('https://example.com/a.jpg');
    for (const { imageUrl } of mosaic.slice(1)) {
      expect(existsSync(join(process.cwd(), 'public', imageUrl!)), imageUrl!).toBe(true);
    }
  });

  it('spreads the drawings among the posters', () => {
    const posters = ['1', '2', '3', '4'].map((n) => tile(n, '23:00', `https://example.com/${n}`));
    const drawings = ['5', '6', '7', '8'].map((n) => tile(n, '20:00', null));
    const pattern = newYearMosaic([...drawings, ...posters], night).map((s) =>
      s.imageUrl!.startsWith('/') ? 'd' : 'p'
    );
    expect(pattern.join('')).toBe('pdpdpdpd');
  });
});

describe('withNewYearCovers', () => {
  it('touches only the night, and only what has no poster', () => {
    const poster = { ...show(), imageUrl: 'https://example.com/a.jpg' };
    const july = { ...show({ startsAt: at('2026-07-01T23:00') }), imageUrl: null };
    expect(withNewYearCovers([poster, july], night)).toEqual([poster, july]);
  });

  it('has a drawing on disk for every listed event, and varies the dinners', () => {
    const covers = withNewYearCovers(
      NEW_YEAR_EVENTS.map((event) => ({ ...newYearRow(event), imageUrl: null as string | null })),
      night
    ).map((event) => event.imageUrl!);
    for (const cover of covers) expect(existsSync(join(process.cwd(), 'public', cover))).toBe(true);
    expect(new Set(covers).size).toBeGreaterThan(12);
  });
});

describe('the hand-checked list', () => {
  it('names each event once', () => {
    const slugs = NEW_YEAR_EVENTS.map((event) => event.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(distinctNewYearEvents(NEW_YEAR_EVENTS.map(newYearRow))).toHaveLength(slugs.length);
  });

  it.each(NEW_YEAR_EVENTS.map((event) => [event.slug, event] as const))(
    '%s belongs to the night and links to its own page',
    (_slug, event) => {
      const row = newYearRow(event);
      expect(isNewYearEvent(row, night)).toBe(true);
      expect(hasDirectLink(row)).toBe(true);
      expect(new URL(row.sourceUrl).protocol).toBe('https:');
      if (row.endsAt) expect(row.endsAt.getTime()).toBeGreaterThan(row.startsAt.getTime());
      expect(['passline-chile', SELECTION.slug]).toContain(event.source);
    }
  );

  const posters = NEW_YEAR_EVENTS.flatMap(({ slug, imageUrl }) =>
    imageUrl ? [[slug, imageUrl] as const] : []
  );

  it.each(posters)('%s has a poster a browser can load', (_slug, imageUrl) => {
    expect(renderableCoverImage(imageUrl)).toBe(imageUrl);
    const { origin, protocol, pathname } = new URL(imageUrl);
    expect(protocol).toBe('https:');
    if (origin === 'https://dondego.cl') {
      expect(existsSync(join(process.cwd(), 'public', pathname)), pathname).toBe(true);
    }
  });

  it('leaves the stand-in drawing only to the two that published no picture', () => {
    const bare = NEW_YEAR_EVENTS.filter((event) => !newYearRow(event).imageUrl);
    expect(bare.map((event) => event.slug)).toEqual(['pulperia-santa-elvira', 'rubaiyat']);
  });
});
