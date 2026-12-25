import { describe, expect, it } from 'vitest';

import { showMatchesVibe, type VibeShow } from '@/lib/event-vibes';
import { ticketeraCategories } from '@/lib/scrapers/ticketeraCategories';
import { eventCategoriesFrom } from '@/lib/taxonomy';

// Listings as they stood in the catalogue on 17 December 2026, each of which
// was filed somewhere a reader would not look for it. Most of them surfaced in
// the "Intelectual" collection, which is made of charla, curso-taller,
// exposicion and tecnologia.

const TICKETERA = ['ticketera'];

function vibeShow(categories: string[]): VibeShow {
  return {
    id: 'x',
    title: 'x',
    startsAt: null,
    categories,
    priceCents: null,
    priceText: null,
    currency: 'CLP',
    imageUrl: null,
    venue: null,
    theater: { name: 'x' },
  };
}

const isIntellectual = (categories: string[]) =>
  showMatchesVibe(vibeShow(categories), 'intelectual');

describe('what a run club prints', () => {
  it('files a run training as sport, not as a course', () => {
    const categories = eventCategoriesFrom({
      title: 'THURSDAY RUN TRAINING 🏃‍♀️🏃',
      venue: 'Parque Araucano',
      venueCategories: ['plataforma-cultural', 'oficina'],
      sourceSlug: 'meetup-santiago',
    });
    expect(categories).toEqual(['deportes']);
    expect(isIntellectual(categories)).toBe(false);
  });

  it.each(['FRIDAY MORNING HIIT! 💪', 'TUESDAY 5K RUN + HIIT STATIONS', 'TUNUYAN CORRE 2027 10K 5K'])(
    'reads %s as sport',
    (title) => {
      expect(eventCategoriesFrom({ title })).toContain('deportes');
    }
  );

  it('still files a real workshop as a course', () => {
    expect(eventCategoriesFrom({ title: 'Workshop: #IAmRemarkable' })).toEqual(['curso-taller']);
  });
});

describe('a synopsis says what an event is, not what it is about', () => {
  it('does not file a play about artificial intelligence under technology', () => {
    const categories = eventCategoriesFrom({
      title: 'V.E.R.A',
      venue: 'MATUCANA 100 / ESPACIO PATRICIO BUNSTER',
      description:
        'Fecha: 3 al 20/12 Hora: Jue a vie 19:30 h. Sáb a dom 18:30 h. V.E.R.A Tras un funeral, una familia se reúne alrededor de una mesa para reencontrarse con una hermana que regresa después de años de ausencia. Lo que comienza como una cena marcada por las tensiones familiares pronto deriva en una conversación sobre la memoria, la identidad y el avance de la inteligencia artificial en nuestras vidas',
      venueCategories: TICKETERA,
    });
    expect(isIntellectual(categories)).toBe(false);
  });

  it('does not file a film in which someone gives lessons as a course', () => {
    const categories = eventCategoriesFrom({
      title: 'La Francisca',
      venue: 'Sala Nemesio',
      description:
        'LA FRANCISCA Francisca sueña con abandonar la ciudad de Tocopilla. También sueña con ayudar a su hermanito, Diego, catalogado de autista. Cuando Fernando, el nuevo profesor de Diego le ofrece darle clases particulares, Francisca acepta, ilusionada, sin percatarse que acaba de activar un mecanismo cuyas consecuencias son irreversibles. FICHA TÉCNICA Título: La Francisca Dirección: Rodrigo Litor',
      venueCategories: TICKETERA,
    });
    expect(categories).toEqual(['cine']);
  });

  it('still lets the synopsis name the form', () => {
    expect(
      eventCategoriesFrom({
        title: 'DISCO ALAMODA',
        venue: 'Espacio CV / Piso -2 CV Galería / Alonso de Córdova 4355 - Vitacura',
        description: 'SAB 19 DIC DISCO A LA MODA / FIESTA Sábado 19 de Diciembre / 22:00 - 03:00',
        venueCategories: TICKETERA,
      })
    ).toEqual(['fiesta-y-vida-nocturna']);
  });
});

describe("a hall's name", () => {
  it('does not make a tribute concert in a church a religious event', () => {
    expect(
      eventCategoriesFrom({ title: 'Candlelight: Lo Mejor de los 80', venue: 'Iglesia de San Ignacio' })
    ).toEqual(['concierto']);
  });

  it('does not make a season at a foundation-run hall charity', () => {
    const categories = eventCategoriesFrom({
      title: 'Gibran Alcocer en CA660',
      venue: 'Centro Cultural CA660 de la Fundación CorpArtes',
    });
    expect(categories).not.toContain('beneficencia');
  });

  it('still tells a play apart at a theater nobody catalogued', () => {
    expect(eventCategoriesFrom({ title: 'Soberana', venue: 'TEATRO DEL PUENTE' })).toEqual([
      'obra-de-teatro',
    ]);
  });
});

describe('a platform that lists one thing', () => {
  it('keeps a Songkick gig a concert whatever the venue is called', () => {
    expect(
      eventCategoriesFrom({
        title: 'DJ Raff @ Galeria CIMA',
        venue: 'Galeria CIMA',
        sourceSlug: 'songkick-santiago',
      })
    ).toEqual(['concierto']);
  });
});

describe('words that only look like a category', () => {
  it('does not read the surname Iglesias as a church', () => {
    expect(eventCategoriesFrom({ category: 'artes visuales', title: 'ALE IGLESIAS' })).toEqual([
      'exposicion',
    ]);
  });

  it('does not read a concert of photographs-in-song as an exhibition', () => {
    const categories = eventCategoriesFrom({
      title: 'LD: Tata Barahona · 15 años de Fotografías',
      description: 'Larga Duración es un concierto que busca celebrar la trayectoria',
    });
    expect(categories).toEqual(['concierto']);
  });

  it('does not read Mussorgsky as an exhibition', () => {
    expect(
      eventCategoriesFrom({
        category: 'Conciertos y recitales',
        title: 'Concierto Dramatizado: Cuadros de una exposición',
      })
    ).not.toContain('exposicion');
  });

  it('does not read "lo que vino después" as wine', () => {
    expect(
      eventCategoriesFrom({ title: '"El ataud, o lo que vino despues" de DETUCH' })
    ).not.toContain('gastronomia');
  });

  it("files children's storytelling with the family, not with lectures", () => {
    const categories = eventCategoriesFrom({ title: 'Cuentacuentos “La Oruga Glotona”' });
    expect(categories).toContain('familia');
    expect(categories).not.toContain('charla');
  });
});

describe('a mixed venue', () => {
  it('does not file a painting retrospective under sport', () => {
    expect(
      eventCategoriesFrom({
        category: 'Vecinos',
        title: 'Burchard: trayectoria fundamental',
        venue: 'Centro Cultural El Tranque',
        venueCategories: ['centro-cultural', 'parque', 'centro-deportivo'],
      })
    ).not.toContain('deportes');
  });

  it('still trusts a venue that is a sports centre first', () => {
    expect(
      eventCategoriesFrom({ title: 'Jornada abierta', venueCategories: ['centro-deportivo'] })
    ).toEqual(['deportes']);
  });
});

describe('ticketera genre labels', () => {
  it.each(['Vallenato', 'Regional Mexicano', 'Alternativa', 'Samba', 'Afrobeat', 'Show En Vivo'])(
    'reads %s as live music',
    (label) => {
      expect(ticketeraCategories(label, 'LP')).toEqual(['concierto']);
    }
  );

  it('reads an "Encuentro" as a talk', () => {
    expect(ticketeraCategories('Encuentro', 'Cristián Warnken - La Conversación infinita')).toEqual([
      'charla',
    ]);
  });
});
