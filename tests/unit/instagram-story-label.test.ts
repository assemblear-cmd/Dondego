import { saysWhatItIs } from '@/lib/instagram/poster-text';
import { eventKind, storyLabel } from '@/lib/instagram/story-label';

// The lines are what the reader really made of these posters, mistakes included.
describe('saysWhatItIs', () => {
  it.each([
    ['Fiesta de Año Nuevo', ['FIESTADEANONUEV', '27', 'BARDE AI']],
    ['Vigías del Abordaje - Colectivo Flauta Dulce', ["'VICIAS DEL", 'ABORDAJE', 'EN', 'BREVE']],
    ['Vacas (muuoh) - Teatro Tangente | Ciclo de Teatro', ['VACAS', 'MUUOH', 'REVE']],
    [
      'ONE - NACIÓN TRIBAL - AFTER PARTY - 1 DE ENERO - 7AM - SPOT FREEDOM',
      ['HACON', 'TRIBAL', 'JAFAXH ROJO BANE DORIAN', 'STRONG', 'FST', 'AFTER PARTY', 'OFICIAL',
        'VIE O1ENE FREECOM', '07:00 AM A 01:00 PM', 'RECOLETA 345'],
    ],
  ])('finds "%s" on its poster', (title, lines) => {
    expect(saysWhatItIs(lines, title)).toBe(true);
  });

  it.each([
    ['El Cuarto Oscuro - Acompañamiento Dramatúrgico 2027', []],
    ['Chaika', ['Teatro UC']],
    ['LA VIDENTE', ['ENERO 2027', 'TEATRO', 'AMIL', 'ADELANTOS', 'FESTIVAL2027', 'LOVASAVVIR']],
    // The festival's name, or half of the event's, is not the event's.
    ['Teatro a Mil: La Omisión de la Familia Coleman', ['ENERO 2027', 'TEATRO', 'AMIL']],
    ['EXIT PUDAHUEL - TEATRO A MIL 2027', ['ENERO 2027', 'TEATRO', 'AMIL', 'Pudahuel']],
  ])('does not find "%s" on a photograph', (title, lines) => {
    expect(saysWhatItIs(lines, title)).toBe(false);
  });
});

describe('eventKind', () => {
  it.each([
    ['Tosca | 2027', 'Ópera', 'Ópera'],
    ['El Cascanueces', 'Ballet y danza', 'Ballet'],
    ['Gala de Escuelas de Danza Latinoamericanas', 'Ballet y danza', 'Danza'],
    ['La novicia rebelde', 'Musical', 'Musical'],
    ['El Mago de OZ: El ballet', 'teatro', 'Ballet'],
    ['Ciclo de circo-Boda de a 3', 'teatro', 'Circo'],
    // Words a title only mentions.
    ['El fantasma de la ópera', 'teatro', 'Teatro'],
    ['Opera Prima: MATERIAL DE RELLENO', 'teatro', 'Teatro'],
    ['Sillas musicales', 'teatro', 'Teatro'],
    ['Hermanas', null, 'Teatro'],
  ])('calls "%s" (%s) %s', (title, genre, kind) => {
    expect(eventKind({ title, genre, categories: ['obra-de-teatro'] })).toBe(kind);
  });

  it('falls back to the site category, and never prints "Otros"', () => {
    const title = 'Convocatoria | Director/a de la Escuela de Ballet';
    expect(eventKind({ title, genre: 'teatro', categories: ['charla', 'obra-de-teatro'] })).toBe('Charla');
    expect(eventKind({ title: 'Los Mirlos', categories: ['english', 'concierto'] })).toBe('Concierto');
    expect(eventKind({ title: 'Gala Downza', categories: ['otros'] })).toBe('Evento');
    expect(eventKind({ title: 'Gala Downza', categories: [] })).toBe('Evento');
  });
});

describe('storyLabel', () => {
  it('drops what is not part of the name', () => {
    const categories = ['concierto'];
    expect(storyLabel({ title: 'Tosca | 2027', genre: 'Ópera', categories }).title).toBe('Tosca');
    expect(storyLabel({ title: '🎊 JAZZ CLUB 🎵 MIÉRCOLES ★ Club &amp; Bar', categories }).title).toBe(
      'JAZZ CLUB MIÉRCOLES Club & Bar'
    );
  });
});
