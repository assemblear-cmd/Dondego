import { eventCategoriesFrom, normalizeEventCategories } from '@/lib/taxonomy';

describe('normalizeEventCategories', () => {
  it('maps GAM visual arts labels to exposicion', () => {
    expect(normalizeEventCategories('Artes visuales y mediales')).toContain('exposicion');
  });

  it('does not treat popular art works as pop concerts or theater plays', () => {
    expect(normalizeEventCategories('Exposición de obras de arte popular')).toEqual(['exposicion']);
  });

  it('maps book launches and ideas programs to charla', () => {
    expect(normalizeEventCategories('Lanzamiento de libro: Pajarona')).toContain('charla');
    expect(normalizeEventCategories('Ideas y Pensamiento contemporáneo')).toContain('charla');
  });

  it('maps interactive labs and treasure hunts to evento-interactivo', () => {
    expect(normalizeEventCategories('Laboratorio Señales Interactivas')).toContain('evento-interactivo');
    expect(normalizeEventCategories('Búsqueda del tesoro en GAM')).toContain('evento-interactivo');
  });

  it('can assign both charla and evento-interactivo to mixed programs', () => {
    expect(normalizeEventCategories('Charla magistral con experiencia interactiva')).toEqual(
      expect.arrayContaining(['charla', 'evento-interactivo'])
    );
  });

  it('maps Eventbrite business, tech and networking labels', () => {
    expect(normalizeEventCategories('Santiago Tech Mixer and Social (Tech / AI / Data / IT)')).toEqual(
      expect.arrayContaining(['tecnologia', 'fiesta-y-vida-nocturna'])
    );
    expect(normalizeEventCategories('Meeting or Networking Event')).toContain('networking');
    expect(normalizeEventCategories('Business & Professional Conference')).toContain('negocios');
  });

  it('maps Fever immersive and comedy formats without forcing them into theater', () => {
    expect(normalizeEventCategories('Dopamine Land: a multi-sensory immersive experience')).toContain(
      'evento-interactivo'
    );
    expect(normalizeEventCategories('Stand-up comedy night')).toContain('comedia');
  });

  it('maps food, wellness, family and charity source categories', () => {
    expect(normalizeEventCategories('Food & Drink wine tasting')).toContain('gastronomia');
    expect(normalizeEventCategories('Health & Wellness seminar')).toContain('salud-y-bienestar');
    expect(normalizeEventCategories('Family kids school activity')).toContain('familia');
    expect(normalizeEventCategories('Charity & Causes fundraiser')).toContain('beneficencia');
  });
});

describe('eventCategoriesFrom — the shared categorisation rule', () => {
  it('finds Spanish tech events the old English-only stem missed', () => {
    // "Tecnología" never contained the "tech" stem, so these events used to
    // fall through to `otros` — or to `obra-de-teatro` via the hardcoded label.
    expect(eventCategoriesFrom({ title: 'Tecnologías emergentes en Santiago' })).toContain(
      'tecnologia'
    );
    expect(eventCategoriesFrom({ title: 'Meetup de programación en Providencia' })).toContain(
      'tecnologia'
    );
    expect(
      eventCategoriesFrom({
        title: 'Encuentro anual',
        description: 'Una jornada sobre inteligencia artificial y ciberseguridad para equipos.',
      })
    ).toContain('tecnologia');
  });

  it('no longer tags a dance show as tech because its title contains "ai"', () => {
    expect(eventCategoriesFrom({ title: 'Bailando bajo la lluvia' })).not.toContain('tecnologia');
    expect(eventCategoriesFrom({ title: 'Cultura popular chilena' })).not.toContain('concierto');
  });

  it('reads the schema.org subtype the source publishes', () => {
    expect(eventCategoriesFrom({ title: 'Sin pistas', schemaTypes: ['musicevent'] })).toContain(
      'concierto'
    );
    expect(eventCategoriesFrom({ title: 'Sin pistas', schemaTypes: ['businessevent'] })).toContain(
      'negocios'
    );
  });

  it('does not force everything into theatre the way the "teatro" label did', () => {
    expect(normalizeEventCategories('teatro')).toEqual(['obra-de-teatro']);
    expect(
      eventCategoriesFrom({
        title: 'Hackathon de datos abiertos',
        venue: 'Centro Cultural GAM',
      })
    ).not.toContain('obra-de-teatro');
  });

  it('still recognises the stage repertoire', () => {
    expect(eventCategoriesFrom({ category: 'Teatro', title: 'Antígona' })).toContain(
      'obra-de-teatro'
    );
    expect(eventCategoriesFrom({ title: 'El Lago de los Cisnes — Ballet' })).toContain(
      'obra-de-teatro'
    );
  });

  it('ignores boilerplate past the opening of a description', () => {
    const description = `${'Una obra de teatro clásica. '.repeat(20)} Patrocinado por una empresa de software.`;
    expect(eventCategoriesFrom({ title: 'Obra', description })).not.toContain('tecnologia');
  });

  it('falls back to otros only when nothing matches', () => {
    expect(eventCategoriesFrom({ title: 'Zzz' })).toEqual(['otros']);
  });
});
