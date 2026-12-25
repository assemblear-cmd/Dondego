import { dateMetaDescription, dateMetaTitle, namedEvents, type DateCopyShow } from '@/lib/date-copy';

// What a day of the calendar says in a search result. People look a day up as
// "eventos 31 de octubre 2026"; the title has to say that, and the description
// has to be about that day and no other.

const DAY = '2026-12-31';

function show(title: string, categories: string[], over: Partial<DateCopyShow> = {}): DateCopyShow {
  // 21:00 on 31 December in Santiago.
  return { title, categories, startsAt: new Date('2027-01-01T00:00:00Z'), ...over };
}

describe('the title of a day', () => {
  it('opens with the words the day is searched by', () => {
    expect(dateMetaTitle('es', DAY)).toBe(
      'Eventos 31 de diciembre 2026 en Santiago: panoramas del jueves'
    );
  });

  it('is written in the language of the page', () => {
    expect(dateMetaTitle('en', DAY)).toBe(
      "Events in Santiago, December 31, 2026: what's on Thursday"
    );
  });

  it('names the day in the address, whatever the hour is in UTC', () => {
    expect(dateMetaTitle('es', '2027-01-01')).toContain('1 de enero 2027');
    expect(dateMetaTitle('es', '2027-01-01')).toContain('viernes');
  });
});

describe('the events a day is described by', () => {
  it('takes one of each kind before a second of any', () => {
    expect(
      namedEvents(
        [
          show('Fiesta Uno', ['fiesta-y-vida-nocturna']),
          show('Fiesta Dos', ['fiesta-y-vida-nocturna']),
          show('Los Mirlos', ['concierto']),
          show('Nimiedades', ['obra-de-teatro']),
        ],
        DAY
      )
    ).toEqual(['Los Mirlos', 'Nimiedades', 'Fiesta Uno']);
  });

  it('goes round again when the day has fewer kinds than names', () => {
    expect(
      namedEvents([show('Anyma', ['concierto']), show('Los Mirlos', ['concierto'])], DAY)
    ).toEqual(['Anyma', 'Los Mirlos']);
  });

  it('names a night once when the venue and the seller both list it', () => {
    expect(
      namedEvents(
        [show('Anyma @ Espacio Riesco', ['concierto']), show('ANYMA', ['fiesta-y-vida-nocturna'])],
        DAY
      )
    ).toEqual(['Anyma']);
  });

  it('leaves out season passes, which carry a date but are not an outing', () => {
    expect(
      namedEvents(
        [
          show('Abono Femenino Universidad de Chile', ['deportes']),
          show('Abonos Unión Española 2026', ['deportes']),
          show('Membresía Anual Sala Nemesio', ['cine']),
        ],
        DAY
      )
    ).toEqual([]);
  });

  it('leaves out a run that began on another day', () => {
    expect(
      namedEvents(
        [show('Burchard', ['exposicion'], { startsAt: new Date('2026-11-05T15:00:00Z') })],
        DAY
      )
    ).toEqual([]);
  });

  it('drops the date and the decoration from a name', () => {
    expect(
      namedEvents(
        [
          show('🎊 AÑO NUEVO SUBTE 2027 🎊 JUEVES 31 DICIEMBRE ★ Club Subterráneo', ['concierto']),
          show('Jorge Alis-MALON - Miércoles 30 Diciembre 20 hrs', ['comedia']),
        ],
        DAY
      )
    ).toEqual(['AÑO NUEVO SUBTE 2027', 'Jorge Alis-MALON']);
  });
});

describe('the description of a day', () => {
  const shows = [
    show('Anyma', ['concierto']),
    show('Nimiedades', ['obra-de-teatro'], { isFree: true }),
    show('Fiesta Uno', ['fiesta-y-vida-nocturna']),
    show('Fiesta Dos', ['fiesta-y-vida-nocturna']),
  ];

  it('says how many, which and how many are free', () => {
    expect(dateMetaDescription('es', DAY, shows)).toBe(
      '4 eventos en Santiago el jueves 31 de diciembre de 2026: Anyma, Nimiedades, Fiesta Uno y más. 1 gratis. Con hora, lugar, precio y entradas.'
    );
    expect(dateMetaDescription('en', DAY, shows)).toBe(
      '4 events in Santiago, Chile on Thursday, December 31, 2026: Anyma, Nimiedades, Fiesta Uno and more. 1 free. With times, venues, prices and ticket links.'
    );
  });

  it('promises no more than what it named when that is everything', () => {
    const text = dateMetaDescription('es', DAY, [show('Anyma', ['concierto'])]);
    expect(text).toContain('1 evento en Santiago');
    expect(text).toContain(': Anyma. ');
    expect(text).not.toContain('y más');
    expect(text).not.toContain('gratis');
  });

  it('still counts a day on which nothing can be named', () => {
    const text = dateMetaDescription('es', DAY, [show('Abono Magallanes 2026', ['deportes'])]);
    expect(text).toBe(
      '1 evento en Santiago el jueves 31 de diciembre de 2026. Con hora, lugar, precio y entradas.'
    );
  });

  it('says so when the day is empty', () => {
    expect(dateMetaDescription('es', DAY, [])).toContain('Todavía no hay eventos');
    expect(dateMetaDescription('en', DAY, [])).toContain('Nothing is listed');
  });

  it('leaves no placeholder unfilled', () => {
    for (const locale of ['es', 'en'] as const) {
      expect(dateMetaTitle(locale, DAY)).not.toMatch(/[{}]/);
      expect(dateMetaDescription(locale, DAY, shows)).not.toMatch(/[{}]/);
      expect(dateMetaDescription(locale, DAY, [])).not.toMatch(/[{}]/);
    }
  });
});
