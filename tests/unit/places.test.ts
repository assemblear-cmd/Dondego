import { describe, expect, it } from 'vitest';
import {
  canonicalPlaceSlug,
  groupPlaces,
  placeDirectory,
  placeOf,
  placePath,
  splitVenue,
  type PlaceShow,
} from '@/lib/places';
import { SITEMAP_SECTIONS, sitemapSections } from '@/lib/seo';

const GAM = {
  slug: 'gam',
  name: 'Centro Cultural Gabriela Mistral',
  website: 'https://gam.cl',
  categories: ['centro-cultural'],
};
const PUNTOTICKET = {
  slug: 'puntoticket',
  name: 'PuntoTicket',
  website: 'https://puntoticket.com',
  categories: ['ticketera'],
};
const DIRECTORY = placeDirectory([GAM, PUNTOTICKET]);

let nextId = 0;
function show(
  theater: typeof GAM,
  venue: string | null,
  title = 'Una función',
  startsAt: string | null = '2027-01-10T23:00:00.000Z'
): PlaceShow {
  nextId += 1;
  return {
    id: `s${nextId}`,
    title,
    startsAt: startsAt ? new Date(startsAt) : null,
    venue,
    theater: { name: theater.name, slug: theater.slug, categories: theater.categories },
  };
}

describe('splitVenue', () => {
  it('cuts a comuna off the end of a venue', () => {
    expect(splitVenue('Teatro Caupolicán - Santiago Centro')).toEqual({
      name: 'Teatro Caupolicán',
      comuna: 'Santiago Centro',
    });
    expect(splitVenue('Estadio Nacional - Ñuñoa')).toEqual({
      name: 'Estadio Nacional',
      comuna: 'Ñuñoa',
    });
  });

  it('leaves a tail that is not a comuna where it is', () => {
    expect(splitVenue('Matucana 100 - Sala 2')).toEqual({
      name: 'Matucana 100 - Sala 2',
      comuna: null,
    });
    expect(splitVenue('  Blondie ')).toEqual({ name: 'Blondie', comuna: null });
  });
});

describe('placeOf', () => {
  it('takes the house for a venue read directly, whatever hall it names', () => {
    expect(placeOf(show(GAM, 'Sala A1'))).toEqual({ slug: 'gam', name: GAM.name, comuna: null });
    expect(placeOf(show(GAM, null))?.slug).toBe('gam');
  });

  it("takes a platform's venue, not the platform", () => {
    expect(placeOf(show(PUNTOTICKET, 'Teatro Caupolicán - Santiago Centro'))).toEqual({
      slug: 'teatro-caupolican',
      name: 'Teatro Caupolicán',
      comuna: 'Santiago Centro',
    });
  });

  it('files two spellings of one venue under one slug', () => {
    expect(placeOf(show(PUNTOTICKET, 'Club Subterráneo'))?.slug).toBe(
      placeOf(show(PUNTOTICKET, 'club subterraneo'))?.slug
    );
  });

  it('finds no place in a comuna, a placeholder or nothing', () => {
    expect(placeOf(show(PUNTOTICKET, null))).toBeNull();
    expect(placeOf(show(PUNTOTICKET, 'Providencia'))).toBeNull();
    expect(placeOf(show(PUNTOTICKET, 'Santiago'))).toBeNull();
    expect(placeOf(show(PUNTOTICKET, 'Por confirmar'))).toBeNull();
    expect(placeOf(show(PUNTOTICKET, 'Online'))).toBeNull();
    expect(placeOf(show(PUNTOTICKET, 'Location TBA'))).toBeNull();
    expect(placeOf(show(PUNTOTICKET, 'Lugar por confirmar'))).toBeNull();
  });
});

describe('placeDirectory', () => {
  it('holds venues and leaves platforms out', () => {
    expect([...DIRECTORY.venues.keys()]).toEqual(['gam']);
  });

  it("reads a platform's spelling of a known venue as that venue", () => {
    expect(canonicalPlaceSlug('gam', DIRECTORY)).toBe('gam');
    expect(canonicalPlaceSlug('centro-cultural-gabriela-mistral', DIRECTORY)).toBe('gam');
    expect(canonicalPlaceSlug('blondie', DIRECTORY)).toBe('blondie');
  });
});

describe('groupPlaces', () => {
  it('folds a venue and the platforms selling it into one place', () => {
    const places = groupPlaces(
      [
        show(PUNTOTICKET, 'GAM', 'Danza'),
        show(GAM, 'Sala A1', 'Teatro'),
        show(PUNTOTICKET, 'Centro Cultural Gabriela Mistral', 'Circo'),
        show(PUNTOTICKET, 'Blondie - Santiago Centro', 'Fiesta'),
      ],
      DIRECTORY
    );

    expect(places.map((place) => [place.slug, place.shows.length])).toEqual([
      ['gam', 3],
      ['blondie', 1],
    ]);
    expect(places[0].name).toBe(GAM.name);
    expect(places[0].website).toBe('https://gam.cl');
    expect(places[1]).toMatchObject({ name: 'Blondie', comuna: 'Santiago Centro', website: null });
  });

  it('counts a night listed by both the venue and a platform once, keeping the venue row', () => {
    const fromPlatform = show(PUNTOTICKET, 'GAM', 'LA TEMPESTAD');
    const fromVenue = show(GAM, 'Sala A1', 'La Tempestad');
    const otherNight = show(GAM, 'Sala A1', 'La Tempestad', '2027-01-11T23:00:00.000Z');

    const [gam] = groupPlaces([fromPlatform, fromVenue, otherNight], DIRECTORY);
    expect(gam.shows.map((s) => s.id)).toEqual([fromVenue.id, otherNight.id]);
  });

  it('keeps undated listings apart and lists them last', () => {
    const undatedA = show(GAM, null, 'Muestra', null);
    const undatedB = show(GAM, null, 'Muestra', null);
    const dated = show(GAM, null, 'Estreno');

    const [gam] = groupPlaces([undatedA, undatedB, dated], DIRECTORY);
    expect(gam.shows.map((s) => s.id)).toEqual([dated.id, undatedA.id, undatedB.id]);
  });

  it('names a platform-only place by its most common spelling', () => {
    const [place] = groupPlaces(
      [
        show(PUNTOTICKET, 'club subterraneo', 'A'),
        show(PUNTOTICKET, 'Club Subterráneo', 'B'),
        show(PUNTOTICKET, 'Club Subterráneo', 'C'),
      ],
      DIRECTORY
    );
    expect(place.name).toBe('Club Subterráneo');
  });
});

describe('the places part of the sitemap', () => {
  it('lists the index and one address per place', () => {
    expect(SITEMAP_SECTIONS).toContain('places');
    const { places } = sitemapSections({
      now: new Date('2026-12-17T12:00:00.000Z'),
      events: [],
      places: [{ slug: 'gam' }, { slug: 'blondie' }],
    });
    expect(places.map((entry) => new URL(entry.url).pathname)).toEqual([
      '/lugares',
      placePath('gam'),
      placePath('blondie'),
    ]);
  });
});
