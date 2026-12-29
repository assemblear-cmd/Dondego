import {
  CAPTION_LIMIT,
  buildInstagramCaption,
  captionDescription,
  instagramHashtags,
} from '@/lib/instagram/format';
import { postAddress, readPostCode } from '@/lib/instagram/link';
import {
  MIRROR_WINDOW_HOURS,
  isThisWeekend,
  pickMirrorTarget,
  postOnAccount,
} from '@/lib/instagram/mirror';
import type { PosterEvent } from '@/lib/poster/event';
import { withTilde } from '@/lib/poster/source';

// August 2026: the 21st is a Friday, so the 21st–23rd are that weekend.
const THURSDAY = new Date('2026-08-20T16:00:00Z'); // 12:00 in Santiago

const LONG_ENOUGH =
  'Una descripción suficientemente larga como para pasar el filtro mínimo del agente y llenar ' +
  'algo del espacio disponible en el pie de foto.';

function ev(overrides: Partial<PosterEvent> = {}): PosterEvent {
  return {
    source: 'show',
    id: 'cmwuy2xz400spc5k6ge7kdo0w',
    title: 'Pronóstico de risas',
    venue: 'Teatro El Cachafaz',
    city: 'Santiago',
    startsAt: new Date('2026-08-22T01:15:00Z'), // Friday 21:15 in Santiago
    description: LONG_ENOUGH,
    imageUrl: 'https://example.test/poster.jpg',
    ticketUrl: 'https://ticketplus.cl/events/pronostico-de-risas-viernes-21-agosto',
    priceText: '8800 CLP',
    categories: ['comedia'],
    ...overrides,
  };
}

function row(overrides: Partial<Parameters<typeof pickMirrorTarget>[0][number]> = {}) {
  return {
    source: 'show',
    sourceId: 'a',
    title: 'A',
    startsAt: new Date('2026-08-22T01:15:00Z'),
    postedAt: new Date('2026-08-20T12:00:00Z'),
    ...overrides,
  };
}

describe('pickMirrorTarget', () => {
  it('takes the channel post the mirror has not carried over yet', () => {
    const older = row({ sourceId: 'a', postedAt: new Date('2026-08-20T06:00:00Z') });
    const newer = row({ sourceId: 'b', postedAt: new Date('2026-08-20T12:00:00Z') });

    expect(pickMirrorTarget([older, newer], new Set(), THURSDAY)?.sourceId).toBe('b');
    expect(pickMirrorTarget([older, newer], new Set(['show:b']), THURSDAY)?.sourceId).toBe('a');
    expect(pickMirrorTarget([older, newer], new Set(['show:a', 'show:b']), THURSDAY)).toBeNull();
  });

  it('never posts an event that has already started', () => {
    const started = row({ startsAt: new Date('2026-08-20T15:00:00Z') }); // an hour ago
    expect(pickMirrorTarget([started], new Set(), THURSDAY)).toBeNull();
  });

  it('still posts an event with no date at all', () => {
    expect(pickMirrorTarget([row({ startsAt: null })], new Set(), THURSDAY)?.sourceId).toBe('a');
  });

  it('lets a backlog go rather than catching up on it', () => {
    const stale = row({ postedAt: new Date(THURSDAY.getTime() - 40 * 3_600_000) });
    expect(MIRROR_WINDOW_HOURS).toBeLessThan(40);
    expect(pickMirrorTarget([stale], new Set(), THURSDAY)).toBeNull();
  });

  it('treats the same id in the two source tables as two different events', () => {
    const show = row({ source: 'show', sourceId: 'x' });
    expect(pickMirrorTarget([show], new Set(['event:x']), THURSDAY)?.source).toBe('show');
  });
});

describe('isThisWeekend', () => {
  it('banners the coming Friday–Sunday and nothing else', () => {
    expect(isThisWeekend(ev(), THURSDAY)).toBe(true);
    expect(isThisWeekend(ev({ startsAt: new Date('2026-08-25T23:00:00Z') }), THURSDAY)).toBe(false);
    expect(isThisWeekend(ev({ startsAt: null }), THURSDAY)).toBe(false);
  });
});

describe('postOnAccount', () => {
  const event = ev({ ticketUrl: 'https://ticketplus.cl/events/fiesta' });
  const posted = (caption: string) => ({ caption, postedAt: THURSDAY });

  it('recognises its own post by the short address', () => {
    const own = posted(buildInstagramCaption(event));
    expect(postOnAccount(event, [posted('Otra cosa'), own])).toBe(own);
  });

  it('recognises a post by hand by the ticket link', () => {
    const byHand = posted(`Fiesta 👉 ${event.ticketUrl}`);
    expect(postOnAccount(event, [byHand])).toBe(byHand);
    expect(postOnAccount(event, [posted('Fiesta'), posted('')])).toBeNull();
  });

  it('does not take a longer link for the same event', () => {
    expect(postOnAccount(event, [posted(`👉 Comprar entradas: ${event.ticketUrl}-2`)])).toBeNull();
  });
});

describe('the short address', () => {
  it('ends in a code that reads back however it was typed', () => {
    expect(postAddress('cmwuy2xz400spc5k6ge7kdo0w')).toBe('dondego.cl/ig/7kdo0w');
    expect(readPostCode('7KDO0W')).toBe('7kdo0w');
  });

  it.each(['', '7kdo0', '7kdo0ww', '7kdo%w', 'año-26'])('refuses %j as a code', (typed) => {
    expect(readPostCode(typed)).toBeNull();
  });
});

describe('instagramHashtags', () => {
  it('leads with the brand, then the event, then discovery', () => {
    const tags = instagramHashtags(ev(), { isThisWeekend: true });
    expect(tags.slice(0, 3)).toEqual(['#DondeGO', '#Santiago', '#Comedia']);
    expect(tags).toContain('#FinDeSemana');
  });

  it('never repeats a tag and never runs long', () => {
    const tags = instagramHashtags(ev({ categories: ['otros'] }), { isThisWeekend: true });
    expect(new Set(tags).size).toBe(tags.length);
    expect(tags.length).toBeLessThanOrEqual(10);
  });
});

describe('buildInstagramCaption', () => {
  it('carries every required fact', () => {
    const caption = buildInstagramCaption(ev(), { isThisWeekend: true });
    expect(caption).toContain('ESTE FIN DE SEMANA');
    expect(caption).toContain('Pronóstico de risas');
    expect(caption).toContain('Teatro El Cachafaz');
    expect(caption).toContain('viernes, 21 de agosto · 21:15');
    expect(caption).toContain('8800 CLP');
    expect(caption).toContain('👉 Comprar entradas: link en la bio\n🔗 dondego.cl/ig/7kdo0w\n');
    expect(caption).not.toContain(ev().ticketUrl);
    expect(caption).toContain('#DondeGO');
  });

  it('flattens markup instead of escaping it, since a caption has none', () => {
    const caption = buildInstagramCaption(
      ev({ title: 'Rock & <b>Roll</b>', description: `<p>${LONG_ENOUGH}</p>` }),
      {}
    );
    expect(caption).not.toMatch(/<[a-z/]/i);
    expect(caption).not.toContain('&amp;');
    expect(caption).toContain('Rock & Roll');
  });

  it('drops the banner when the event is not this weekend', () => {
    expect(buildInstagramCaption(ev(), {})).not.toContain('ESTE FIN DE SEMANA');
  });

  it('stays inside the limit by shrinking the description, never the facts', () => {
    const caption = buildInstagramCaption(ev({ description: 'x '.repeat(4000) }), { limit: 420 });
    expect(caption.length).toBeLessThanOrEqual(420);
    expect(caption).toContain('Teatro El Cachafaz');
    expect(caption).toContain('#DondeGO');
  });

  it('drops the description entirely when there is no room worth using', () => {
    const caption = buildInstagramCaption(ev({ description: LONG_ENOUGH }), { limit: 260 });
    expect(caption).not.toContain('descripción');
    expect(caption).toContain('dondego.cl/ig/7kdo0w');
  });

  it('carries the whole description when it fits', () => {
    const description = `${'Una frase del organizador. '.repeat(50)}Final.`;
    expect(buildInstagramCaption(ev({ description }))).toContain(description);
  });

  it('prefers the full text to the organizer’s summary', () => {
    const caption = buildInstagramCaption(ev({ description: 'Resumen.', fullDescription: LONG_ENOUGH }));
    expect(caption).toContain(LONG_ENOUGH);
    expect(caption).not.toContain('Resumen.');
  });

  it('defaults to Instagram’s own limit', () => {
    expect(CAPTION_LIMIT).toBe(2200);
    expect(buildInstagramCaption(ev({ description: 'y '.repeat(5000) })).length).toBeLessThanOrEqual(
      CAPTION_LIMIT
    );
  });
});

describe('captionDescription', () => {
  it('keeps the paragraphs and drops the markup', () => {
    expect(captionDescription('<p\nclass="a">Uno &amp;  dos</p><p>Tres<br>Cuatro</p>\n\n\n\nCinco')).toBe(
      'Uno & dos\nTres\nCuatro\n\nCinco'
    );
    expect(captionDescription(null)).toBe('');
  });

  it('disarms hashtags and mentions only when there are too many for Instagram', () => {
    expect(captionDescription('Con @artista y #rock')).toBe('Con @artista y #rock');
    expect(captionDescription('#tag '.repeat(25))).not.toContain('#');
    expect(captionDescription('@sala '.repeat(25))).not.toContain('@');
  });
});

describe('withTilde', () => {
  it('gives the year its letter back and touches nothing else', () => {
    expect(withTilde('Ano Nuevo Non Stop')).toBe('Año Nuevo Non Stop');
    expect(withTilde('FIESTA DE ANO NUEVO')).toBe('FIESTA DE AÑO NUEVO');
    expect(withTilde('Año Nuevo Cubano nuevo')).toBe('Año Nuevo Cubano nuevo');
  });
});
