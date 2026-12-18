import { describe, expect, it } from 'vitest';
import {
  artistName,
  artistOf,
  artistPath,
  groupArtists,
  performerOf,
  type ArtistShow,
} from '@/lib/artists';
import { SITEMAP_SECTIONS, sitemapSections } from '@/lib/seo';
import { showJsonLd } from '@/lib/structured-data';

const SELLER = ['ticketera', 'plataforma-cultural'];
const LISTINGS_SITE = ['plataforma-cultural'];
const VENUE = ['teatro', 'sala-de-conciertos'];

let nextId = 0;
function show(
  title: string,
  options: { startsAt?: string | null; source?: string[]; categories?: string[] } = {}
): ArtistShow {
  nextId += 1;
  const startsAt = options.startsAt === undefined ? '2027-03-10T00:00:00.000Z' : options.startsAt;
  return {
    id: `s${nextId}`,
    title,
    startsAt: startsAt ? new Date(startsAt) : null,
    categories: options.categories ?? ['concierto'],
    theater: { categories: options.source ?? SELLER },
  };
}

describe('artistName', () => {
  it('takes a bare title as the name', () => {
    expect(artistName('Beth Gibbons')).toBe('Beth Gibbons');
    expect(artistName('BABYMETAL')).toBe('BABYMETAL');
  });

  it('cuts the tour, the venue and the date off after the name', () => {
    expect(artistName('Pixies - en Movistar Arena')).toBe('Pixies');
    expect(artistName('Ed Sheeran - Loop Tour 2026')).toBe('Ed Sheeran');
    expect(artistName('ZAYN @ Movistar Arena')).toBe('ZAYN');
    expect(artistName('JAZE ★ JUEVES 12 NOVIEMBRE ★ Club Subterráneo')).toBe('JAZE');
    expect(artistName('Buena Vista Social Club: El Legado')).toBe('Buena Vista Social Club');
    expect(artistName('EL HUASO FILOMENO / EN LA CAPITAL - SAN MIGUEL')).toBe('EL HUASO FILOMENO');
    expect(artistName('Los Jaivas 2026 Gira 45 años alturas de Macchu Picchu')).toBe('Los Jaivas');
    expect(artistName('Celeste (FR) @ Teatro Parque Cousiño')).toBe('Celeste');
  });

  it('drops what follows a name without a mark', () => {
    expect(artistName('Ariztía en Concierto')).toBe('Ariztía');
    expect(artistName('Jerry Rivera En Chile')).toBe('Jerry Rivera');
    expect(artistName('Atarashii Gakko en Caupolicán')).toBe('Atarashii Gakko');
    expect(artistName('⭐️ PEDRO PASTOR en CHILE - 10 locos años descalzos ⭐️')).toBe('PEDRO PASTOR');
  });

  it('keeps the marks that are part of a name', () => {
    expect(artistName('Ha*Ash - No Me Hablen De Amor Tour')).toBe('Ha*Ash');
    expect(artistName('Kase.O')).toBe('Kase.O');
    expect(artistName('Inti-Illimani')).toBe('Inti-Illimani');
    expect(artistName('AC/DC - Power Up Tour')).toBe('AC/DC');
    expect(artistName('Jesse & Joy - El Despecho Tour')).toBe('Jesse & Joy');
    expect(artistName('A.N.I.M.A.L. @ Sala Metrónomo')).toBe('A.N.I.M.A.L.');
  });

  it('gives no name to a format', () => {
    expect(artistName('Candlelight: Tributo a Adele')).toBeNull();
    expect(artistName('Mentiras: El Tributo')).toBeNull();
    expect(artistName('Undertale Sinfónico')).toBeNull();
    expect(artistName('Fuera de Foco Fest 2000')).toBeNull();
    expect(artistName('Temporada de Ópera 2026')).toBeNull();
  });

  it('gives no name to a club\'s standing night, and reads who plays it', () => {
    expect(artistName('JAZZ CLUB 🎵 MIÉRCOLES 23 DICIEMBRE ★ Club Subterráneo')).toBeNull();
    expect(artistName('ÁNGEL PARRA EN JAZZ CLUB 🎵 SÁBADO 19 DICIEMBRE ★ Club Subterráneo')).toBe(
      'ÁNGEL PARRA'
    );
  });

  it('does not mistake a hall for a format', () => {
    expect(artistName('Manuel Garcia: FIN DE GIRA PANICO - Gran Sala Sinfonica Nacional')).toBe(
      'Manuel Garcia'
    );
  });

  it('gives no name to a title that opens with a description', () => {
    expect(artistName('Concierto Navideño')).toBeNull();
    expect(artistName('Fechas con fila')).toBeNull();
    expect(artistName('MARTES SE SALE! ★ MARTES 08 SEPTIEMBRE ★ Club Subterráneo (+21)')).toBeNull();
    expect(artistName('Inundaremos presenta: tanquemante')).toBeNull();
    expect(artistName('Colombia le canta a Chile')).toBeNull();
    expect(artistName('Lanzamiento de "El Hambre y las Ganas de Comer"')).toBeNull();
    expect(artistName('«XCLNT» – Los Tres')).toBeNull();
  });

  it('gives no name to a shared bill or a sentence', () => {
    expect(artistName("O'FUNK'ILLO + PAPANEGRO - En Vivo")).toBeNull();
    expect(artistName('Entre Periferia, Puerto y Chispop: Nina Carolo')).toBeNull();
    expect(artistName('Juantxo Skalari And La Rude Band meets The Skatalites')).toBeNull();
  });
});

describe('artistOf', () => {
  it('reads a platform listing of a concert or a comedy night', () => {
    expect(artistOf(show('Pixies - en Movistar Arena'))).toEqual({ slug: 'pixies', name: 'Pixies' });
    expect(artistOf(show('Hablando Huevadas', { categories: ['comedia'] }))).toEqual({
      slug: 'hablando-huevadas',
      name: 'Hablando Huevadas',
    });
  });

  it("does not read a venue's own programme", () => {
    expect(artistOf(show('Bach Santiago 56', { source: VENUE }))).toBeNull();
    expect(artistOf(show('Los Tres', { source: [] }))).toBeNull();
  });

  it('does not read a kind of night that is not billed by its act', () => {
    expect(artistOf(show('Hamlet', { categories: ['obra-de-teatro'] }))).toBeNull();
    expect(artistOf(show('Feria del Libro', { categories: [] }))).toBeNull();
  });
});

describe('groupArtists', () => {
  it('gathers every spelling and every source under one artist', () => {
    const artists = groupArtists([
      show('ZAYN @ Movistar Arena', { source: LISTINGS_SITE, startsAt: '2027-03-10T00:00:00.000Z' }),
      show('Zayn - The Konnakol Tour', { startsAt: '2027-03-11T00:00:00.000Z' }),
      show('Arcángel', { startsAt: '2027-04-01T00:00:00.000Z' }),
      show('Arcangel @ Movistar Arena', { source: LISTINGS_SITE, startsAt: '2027-04-02T00:00:00.000Z' }),
      show('Concierto Navideño'),
    ]);
    expect(artists.map((artist) => [artist.slug, artist.shows.length])).toEqual([
      ['arcangel', 2],
      ['zayn', 2],
    ]);
    // Between two spellings used once each, the one that is not shouted.
    expect(artists[1].name).toBe('Zayn');
  });

  it('counts one night listed twice as one date, and keeps the seller’s row', () => {
    const announced = show('Pixies @ Movistar Arena', {
      source: LISTINGS_SITE,
      startsAt: '2027-03-10T00:30:00.000Z',
    });
    const sold = show('Pixies - en Movistar Arena', { startsAt: '2027-03-10T00:00:00.000Z' });
    const second = show('Pixies - en Movistar Arena', { startsAt: '2027-03-11T00:00:00.000Z' });

    const [pixies] = groupArtists([announced, second, sold]);
    expect(pixies.shows.map((entry) => entry.id)).toEqual([sold.id, second.id]);
  });

  it('keeps a listing with no date, each as its own', () => {
    const [artist] = groupArtists([
      show('Djavan', { startsAt: null }),
      show('Djavan', { startsAt: null }),
    ]);
    expect(artist.shows).toHaveLength(2);
  });

  it('puts the artist with most dates first, then by name', () => {
    const artists = groupArtists([
      show('Morat'),
      show('Aitana'),
      show('Camilo', { startsAt: '2027-05-01T00:00:00.000Z' }),
      show('Camilo', { startsAt: '2027-05-02T00:00:00.000Z' }),
    ]);
    expect(artists.map((artist) => artist.name)).toEqual(['Camilo', 'Aitana', 'Morat']);
  });
});

describe('the artists part of the sitemap', () => {
  it('lists the index and then a page per artist', () => {
    expect(SITEMAP_SECTIONS).toContain('artists');
    const { artists } = sitemapSections({
      now: new Date('2027-01-01T12:00:00.000Z'),
      events: [],
      artists: [{ slug: 'pixies' }, { slug: 'zayn' }],
    });
    expect(artists.map((entry) => new URL(entry.url).pathname)).toEqual([
      '/artistas',
      artistPath('pixies'),
      artistPath('zayn'),
    ]);
  });
});

describe('the performer in an event’s structured data', () => {
  const base = {
    id: 'abc',
    title: 'Pixies - en Movistar Arena',
    description: null,
    startsAt: new Date('2027-03-10T00:00:00.000Z'),
    venue: 'Movistar Arena',
    priceText: null,
    priceCents: null,
    currency: 'CLP',
    sourceUrl: null,
    imageUrl: null,
    theater: { name: 'PuntoTicket' },
  };

  it('names the act when the listing is billed by one', () => {
    const data = showJsonLd({ ...base, performer: { name: 'Pixies', type: 'MusicGroup' } });
    expect(data?.performer).toEqual({ '@type': 'MusicGroup', name: 'Pixies' });
  });

  it('calls a musical act a group and a comedian a person', () => {
    expect(performerOf(show('Manuel García'))).toEqual({ name: 'Manuel García', type: 'MusicGroup' });
    expect(performerOf(show('Fede Vigevani', { categories: ['comedia'] }))).toEqual({
      name: 'Fede Vigevani',
      type: 'Person',
    });
    expect(performerOf(show('Concierto Navideño'))).toBeNull();
  });

  it('says nothing when it is not', () => {
    expect(showJsonLd(base)).not.toHaveProperty('performer');
  });
});
