import { describesFilm, eventCategoriesFrom, normalizeEventCategories } from '@/lib/taxonomy';

// "Concierto" is the first keyword in the table and "música" and "musical" are
// among its words, so any show sold on its live music used to become one.
describe('music that is part of something else', () => {
  it.each([
    ['Teatro musical', 'obra-de-teatro'],
    ['Musical', 'obra-de-teatro'],
    ['Musical: VEN Y CANTA', 'obra-de-teatro'],
    ['A través del juego teatral, las máscaras y la música en vivo', 'obra-de-teatro'],
    ['Una obra de teatro con música original', 'obra-de-teatro'],
    ['Un espectáculo de danza y música electrónica', 'obra-de-teatro'],
    ['Noche de stand up con música en vivo', 'comedia'],
  ])('%s is not a concert', (label, kind) => {
    const categories = normalizeEventCategories(label);
    expect(categories[0]).toBe(kind);
    expect(categories).not.toContain('concierto');
  });

  it.each([
    'Música',
    'Espectáculo musical',
    'Noche de música en vivo en el Teatro Coliseo',
    'Concierto teatral',
    'Concierto Dramatizado: El universo de Mafalda',
    'El musical en concierto',
    'Recital de piano y danza contemporánea',
    'Ópera y zarzuela con orquesta',
  ])('%s still is', (label) => {
    expect(normalizeEventCategories(label)).toContain('concierto');
  });
});

describe('describesFilm', () => {
  it('knows a film by its credits, wherever they stand in the text', () => {
    const synopsis = 'La música es el hilo conductor de su vida. '.repeat(20);
    const description = `${synopsis}\nFICHA TÉCNICA\nTítulo original: Behemoth!`;
    expect(describesFilm(description)).toBe(true);
    expect(eventCategoriesFrom({ title: '¡Behemoth!', description })).toEqual(['cine']);
  });

  it.each([
    '(James Gray / 2026 / Estados Unidos / 115′)',
    "(Hirokazu Koreeda / 2026 / Japón / 100')",
    '(David Cronenberg / 1996 / Canadá / 100 minutos)',
  ])('knows them on one line too: %s', (credits) => {
    const description = `Tigre de papel ${credits}\n\nDos hermanos persiguen el sueño americano.`;
    expect(describesFilm(description)).toBe(true);
    expect(describesFilm('Funciones: 12/01/2027 / 20:00 hrs (Sala 1 / 2027 / Platea)')).toBe(false);
  });

  it('is not taken in by a play, which has a ficha técnica and no original title', () => {
    expect(describesFilm('FICHA TÉCNICA\nDirección: Pascal Rambert\nMúsica: Alexandre Meyer')).toBe(
      false
    );
    expect(describesFilm(null)).toBe(false);
  });

  it('does not outrank what the listing calls itself', () => {
    expect(
      eventCategoriesFrom({
        title: 'Concierto: la música de Amélie',
        description: 'FICHA TÉCNICA\nTítulo original: Le fabuleux destin',
      })
    ).toEqual(['concierto']);
  });
});
