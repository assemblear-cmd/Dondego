import {
  META_DESCRIPTION_MAX,
  META_TITLE_MAX,
  plainTitle,
  showMetaDescription,
  showMetaTitle,
  type ShowMetaContext,
  type ShowMetaInput,
} from '@/lib/show-meta';

// What a search result says about an event. The name alone was not enough: a
// reader looking for "pitbull chile 2027" had to be told it is in Chile, when
// and where before there was a reason to click.

const NOW = new Date('2026-12-23T15:00:00Z');
const es: ShowMetaContext = { locale: 'es', now: NOW, over: false };

function show(over: Partial<ShowMetaInput> = {}): ShowMetaInput {
  return {
    title: 'Pitbull',
    description:
      'Entradas para Pitbull en Santander Arena, Santiago. 11 de febrero 2027, 21:00 hrs. Compra en Punto Ticket.',
    // 21:00 on 11 February in Santiago.
    startsAt: new Date('2027-02-12T00:00:00Z'),
    endsAt: null,
    venue: 'Santander Arena - Santiago Centro',
    categories: ['concierto'],
    priceText: null,
    priceCents: null,
    currency: 'CLP',
    sourceUrl: 'https://www.puntoticket.com/pitbull',
    theater: { name: 'PuntoTicket' },
    ...over,
  };
}

describe('the title in a search result', () => {
  it('says where, when and that there are tickets', () => {
    expect(showMetaTitle(show(), es)).toBe('Pitbull en Chile: 11 feb 2027, Santander Arena | Entradas');
  });

  it('is written in the language of the page', () => {
    expect(showMetaTitle(show(), { ...es, locale: 'en' })).toBe(
      'Pitbull in Chile: Feb 11, 2027, Santander Arena | Tickets'
    );
  });

  it('names the city for what does not tour', () => {
    expect(showMetaTitle(show({ title: 'Nimiedades', categories: ['obra-de-teatro'] }), es)).toContain(
      'Nimiedades en Santiago:'
    );
  });

  it('does not repeat a place the title already names', () => {
    expect(showMetaTitle(show({ title: 'Levitation Chile' }), es)).toBe(
      'Levitation Chile: 11 feb 2027, Santander Arena | Entradas'
    );
    expect(showMetaTitle(show({ title: 'Pitbull @ Santander Arena' }), es)).toBe(
      'Pitbull @ Santander Arena en Chile: 11 feb 2027 | Entradas'
    );
  });

  it('drops the least useful pieces first when it runs long', () => {
    const title = showMetaTitle(show({ title: 'Robleis - POV ROB POP WORLD TOUR' }), es);
    expect(title.length).toBeLessThanOrEqual(META_TITLE_MAX);
    expect(title).toContain('11 feb 2027');
  });

  it('leaves a title that is already too long as it is, minus the decoration', () => {
    const title = 'MIÉRCOLES SE BAILA 🎵 MIÉRCOLES 23 DICIEMBRE ★ Club Subterráneo (+21)';
    expect(showMetaTitle(show({ title }), es)).toBe(
      'MIÉRCOLES SE BAILA MIÉRCOLES 23 DICIEMBRE Club Subterráneo (+21)'
    );
  });

  it('promises no tickets for what is free or over', () => {
    expect(showMetaTitle(show({ isFree: true }), es)).toMatch(/\| Gratis$/);
    expect(showMetaTitle(show(), { ...es, over: true })).toMatch(/\| Finalizado$/);
  });

  it('dates a run under way by the day it closes', () => {
    const run = show({
      title: 'Exposición Salvataje',
      categories: ['exposicion'],
      startsAt: new Date('2026-12-01T12:00:00Z'),
      endsAt: new Date('2026-12-30T12:00:00Z'),
    });
    expect(showMetaTitle(run, es)).toContain('hasta el 30 dic 2026');
  });

  it('invents no date for a listing that has none', () => {
    expect(showMetaTitle(show({ startsAt: null }), es)).toBe('Pitbull en Chile: Santander Arena | Entradas');
  });

  it('keeps a title made only of symbols', () => {
    expect(plainTitle('★★★')).toBe('★★★');
  });
});

describe('the description in a search result', () => {
  it('states the facts once, without the source repeating them', () => {
    expect(showMetaDescription(show(), es)).toBe(
      'Pitbull en Santander Arena, Santiago: 11 de febrero de 2027, 21:00. Entradas en puntoticket.com.'
    );
  });

  it('has something to say when the source said nothing', () => {
    expect(showMetaDescription(show({ description: null }), es)).toContain('11 de febrero de 2027');
  });

  it('carries on with the source’s own words, cut between two of them', () => {
    const text = showMetaDescription(
      show({ description: `Una noche inolvidable ${'con sus grandes éxitos '.repeat(20)}` }),
      es
    );
    expect(text).toContain('Una noche inolvidable');
    expect(text.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
    expect(text).toMatch(/[\p{L}]…$/u);
  });

  it('sends nobody to buy a ticket for a night that is over', () => {
    const text = showMetaDescription(show(), { ...es, over: true });
    expect(text).not.toContain('puntoticket.com');
    expect(text).toContain('ya pasó');
  });
});

describe('a plan found in the press', () => {
  const pick = show({
    title: 'Año Nuevo en Luna Bar',
    description: null,
    sourceUrl: 'https://www.latercera.com/finde/noticia/panoramas/',
    theater: { name: 'Selección DondeGO', slug: 'seleccion-dondego' },
  });

  it('is never said to have tickets on the page that announced it', () => {
    expect(showMetaTitle(pick, es)).not.toContain('Entradas');
    expect(showMetaDescription(pick, es)).not.toContain('Entradas');
  });
});
