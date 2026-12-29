import { describe, expect, it } from 'vitest';
import { isInEnglish } from '@/lib/event-language';

// Cut from listings that were on the site in December 2026. What each one says
// about its language is said differently, which is why there is more than one
// way to read it.

describe('an event in English', () => {
  it.each([
    ['the source states it', 'STANLEY JORDAN', 'Duración: 90 minutos\nIdioma: inglés\nEdad: todo público'],
    ['the title says so', 'Queer and friends English talk', null],
    ['the listing says so in Spanish', 'Charla abierta', 'Una charla en inglés sobre arte contemporáneo.'],
    ['the listing says so in English', 'Tour del museo', 'Guided visit in English, every Saturday.'],
    [
      'it is written in English',
      'Victor Patrascan: Stand-up',
      "Whether you're local, an expat, or just passing through, this show is a space to laugh at how we live.",
    ],
    [
      'it is written in English, by an energy summit',
      '10th Latin America Energy Summit',
      'The 10th Latin America Energy Summit - the premier energy event for South America. Renewable energy, power generations, and natural gas in focus.',
    ],
    [
      'it is written in English, by an art school',
      'Meet the Royal College of Art in Santiago',
      "Meet the RCA! The world's #1 art & design university, will be visiting Santiago",
    ],
  ])('%s', (_why, title, description) => {
    expect(isInEnglish({ title, description })).toBe(true);
  });
});

describe('an event that is not in English', () => {
  it.each([
    ['states Spanish', 'THE JULIET LETTERS', 'Idioma: Español\nMúsica de Elvis Costello, in English.'],
    [
      'names English after another language',
      'ESPERANDO A LOS BÁRBAROS',
      'Idioma: Polaco, inglés. Subtítulos al español',
    ],
    ['lists it among several', 'LETTERS', 'Idioma: castellano, inglés, alemán'],
    [
      'only sings in it',
      'La novicia rebelde',
      'Idioma.Texto hablado en español y texto cantado en inglés',
    ],
    ['only has subtitles in it', 'FEOS', 'Obra en español, con subtítulos en inglés.'],
    ['only has a name in it', 'Indómita Luz', 'Título internacional (en inglés): Untamed Light'],
    ['has an English name', 'The Human League', 'La banda británica vuelve a Chile con sus grandes éxitos.'],
    ['has a slogan in it', 'Shrek Rave', 'Fairy tales, freaks and muddy beats'],
    [
      'comes off a list of concerts',
      'Bragolin and Carrellee @ Freedom',
      'Bragolin and Carrellee at Freedom at 2027-02-07T20:00:00',
    ],
    [
      'teaches a method with an English name',
      'Certificación LEGO® SERIOUS PLAY®',
      'Conviértete en facilitador del método. El curso es en español y dura dos días.',
    ],
    ['has nothing to go by', 'Feria de las pulgas', null],
  ])('%s', (_why, title, description) => {
    expect(isInEnglish({ title, description })).toBe(false);
  });

  it('is written for both languages', () => {
    const description =
      'Join us for the opening of the show. Acompáñanos en la inauguración de la muestra, con la presencia de los artistas y el equipo del museo.';
    expect(isInEnglish({ title: 'Inauguración', description })).toBe(false);
  });
});

describe('a film', () => {
  const film = (description: string, title = 'Película') => isInEnglish({ title, description, film: true });

  it('is in English when it was made in it and is not dubbed', () => {
    expect(film('Título original: ¡Behemoth!\nPaís: Estados Unidos\n20,10hrs SUB')).toBe(true);
    expect(film('(James Gray / 2026 / Estados Unidos / 115′) Dos hermanos persiguen el sueño.')).toBe(true);
    expect(film('(Martin McDonagh / 2026 / Reino Unido / 118′) Dos agentes en Isla de Pascua.')).toBe(true);
    // The credits as the Cineteca prints them, one label against the next.
    expect(film('Título original: The ApartmentDuración: 125 minPaís: Estados UnidosDirección: Billy Wilder')).toBe(
      true
    );
  });

  it('counts when it is shown both ways, since one of them is the original', () => {
    expect(film('País: EE.UU.\n15,00hrs DOB\n20,00hrs SUB')).toBe(true);
  });

  it('does not count when only the dubbed one is shown', () => {
    expect(film('País: Estados Unidos\nPelícula doblada al español')).toBe(false);
    expect(film('País: Estados Unidos\n15,00hrs DOB')).toBe(false);
  });

  it('does not count when it was made elsewhere', () => {
    expect(film('País: Bélgica\n20,10hrs SUB')).toBe(false);
    expect(film('País: Polonia, Alemania, Estados Unidos\nSubtitulada')).toBe(false);
    expect(film('País: Japón\nSUB')).toBe(false);
  });

  it('takes a cartoon to be dubbed until something says it is not', () => {
    expect(film('Animación\nPaís: Estados Unidos')).toBe(false);
    expect(film('Animación\nPaís: Estados Unidos\n19,00hrs SUB')).toBe(true);
  });

  it('is told by its original title when the credits leave the country out', () => {
    expect(film('Título original: Dune: Part 3\n21,00hrs SUB', 'Duna: Parte Tres')).toBe(true);
    expect(film('Título original: Wild Horse Nine\n21,00hrs SUB', 'Caballo Salvaje Nueve')).toBe(true);
    // Not said to be in the original, or not an English title.
    expect(film('Título original: Dune: Part 3', 'Duna: Parte Tres')).toBe(false);
    expect(film('Título original: Les Enfants\n21,00hrs SUB')).toBe(false);
  });

  it('believes the credits over everything else', () => {
    const credits = 'País: Estados UnidosColor: ColorIdioma/s hablado/s: EspañolTítulo internacional (en inglés): Light';
    expect(film(credits)).toBe(false);
  });

  it('is not asked whether it was dubbed when it is not a film', () => {
    // "SUB-25" is an age and "Estados Unidos" is where the company is from.
    const description = 'Festival Teatro a Mil SUB-25. País: Estados Unidos.';
    expect(isInEnglish({ title: 'Festival', description })).toBe(false);
  });
});
