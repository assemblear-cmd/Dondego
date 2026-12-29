import { describe, expect, it } from 'vitest';
import { landingCopy, landingHeading } from '@/lib/landing-copy';
import {
  CATEGORY_LANDINGS,
  LANDING_PERIODS,
  dateRangeLabel,
  landingPath,
  landingWindow,
  resolveLanding,
  sitemapLandingPaths,
  windowDayKeys,
} from '@/lib/landings';
import { buildSitemap } from '@/lib/seo';
import { faqJsonLd, itemListJsonLd } from '@/lib/structured-data';
import { isEventCategory } from '@/lib/taxonomy';

// Thursday. The weekend that follows is the 19th and 20th.
const TODAY = '2026-12-17';

describe('resolveLanding', () => {
  it('reads a moment on its own', () => {
    expect(resolveLanding('hoy')).toEqual({ free: false, period: 'hoy' });
    expect(resolveLanding('esta-semana')).toEqual({ free: false, period: 'esta-semana' });
  });

  it('reads the price filter and the category filters', () => {
    expect(resolveLanding('gratis')).toEqual({ filter: 'gratis', free: true });
    expect(resolveLanding('teatro')).toEqual({
      filter: 'teatro',
      free: false,
      category: 'obra-de-teatro',
    });
  });

  it('reads a filter followed by a moment', () => {
    expect(resolveLanding('gratis', 'fin-de-semana')).toEqual({
      filter: 'gratis',
      free: true,
      period: 'fin-de-semana',
    });
    expect(resolveLanding('conciertos', 'hoy')).toMatchObject({
      category: 'concierto',
      period: 'hoy',
    });
  });

  // One address per combination: the same listing under /hoy/gratis as well
  // would be a duplicate for a search engine to choose between.
  it('accepts the two parts in one order only', () => {
    expect(resolveLanding('hoy', 'gratis')).toBeNull();
    expect(resolveLanding('hoy', 'manana')).toBeNull();
  });

  // This route catches every single-segment path no named route claims, so
  // whatever it does not recognise has to stay a 404.
  it('is null for anything that is not a landing', () => {
    expect(resolveLanding('nada')).toBeNull();
    expect(resolveLanding('login')).toBeNull();
    expect(resolveLanding('conciertos', 'nada')).toBeNull();
    expect(resolveLanding('', undefined)).toBeNull();
  });

  // /fin-de-semana is its own, older page.
  it('leaves the bare weekend to the page that already serves it', () => {
    expect(resolveLanding('fin-de-semana')).toBeNull();
    expect(landingPath({ period: 'fin-de-semana' })).toBe('/fin-de-semana');
  });

  it('maps every category address to a real category, once', () => {
    for (const { category } of CATEGORY_LANDINGS) expect(isEventCategory(category)).toBe(true);
    const slugs = CATEGORY_LANDINGS.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs).not.toContain('gratis');
    for (const period of LANDING_PERIODS) expect(slugs).not.toContain(period);
  });
});

describe('landingPath', () => {
  it('round-trips through resolveLanding', () => {
    for (const path of sitemapLandingPaths()) {
      const [first, second] = path.slice(1).split('/');
      // The bare weekend is the one address in the list served elsewhere.
      if (path === '/fin-de-semana') continue;
      const landing = resolveLanding(first, second);
      expect(landing, path).not.toBeNull();
      expect(landingPath(landing!)).toBe(path);
    }
  });

  it('falls back to the calendar when there is nothing to filter by', () => {
    expect(landingPath({})).toBe('/calendario');
  });
});

describe('landingWindow', () => {
  it('covers the day, the next day, the weekend and seven days', () => {
    expect(landingWindow('hoy', TODAY)).toEqual({ start: TODAY, end: TODAY });
    expect(landingWindow('manana', TODAY)).toEqual({ start: '2026-12-18', end: '2026-12-18' });
    expect(landingWindow('fin-de-semana', TODAY)).toEqual({
      start: '2026-12-19',
      end: '2026-12-20',
    });
    expect(landingWindow('esta-semana', TODAY)).toEqual({ start: TODAY, end: '2026-12-23' });
  });

  it('lists each day of a window, across a month boundary too', () => {
    expect(windowDayKeys(landingWindow('esta-semana', TODAY))).toHaveLength(7);
    expect(windowDayKeys({ start: '2026-12-30', end: '2027-01-02' })).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });
});

describe('dateRangeLabel', () => {
  it('writes a day, a pair of days and a span the way a reader would', () => {
    expect(dateRangeLabel(TODAY, TODAY, 'es')).toBe('17 de diciembre');
    expect(dateRangeLabel('2026-12-19', '2026-12-20', 'es')).toBe('19 y 20 de diciembre');
    expect(dateRangeLabel(TODAY, '2026-12-23', 'es')).toBe('17 al 23 de diciembre');
    expect(dateRangeLabel('2026-12-30', '2027-01-02', 'es')).toBe('30 de diciembre al 2 de enero');
  });

  it('follows English order in English', () => {
    expect(dateRangeLabel(TODAY, TODAY, 'en')).toBe('December 17');
    expect(dateRangeLabel(TODAY, '2026-12-23', 'en')).toBe('December 17–23');
  });
});

describe('landingHeading', () => {
  // The word people search with, and the date that shows the page is current.
  it('says "panoramas" and names the date', () => {
    expect(landingHeading('es', resolveLanding('hoy')!, TODAY)).toBe(
      'Panoramas en Santiago hoy, 17 de diciembre'
    );
    expect(landingHeading('es', resolveLanding('gratis', 'fin-de-semana')!, TODAY)).toBe(
      'Panoramas gratis en Santiago este fin de semana, 19 y 20 de diciembre'
    );
  });

  it('names the kind of outing on a category landing', () => {
    expect(landingHeading('es', resolveLanding('conciertos')!, TODAY)).toBe(
      'Conciertos en Santiago'
    );
    expect(landingHeading('en', resolveLanding('conciertos', 'hoy')!, TODAY)).toBe(
      'Concerts in Santiago today, December 17'
    );
  });

  it('names the language on the landing that gathers one', () => {
    const english = resolveLanding('english');
    expect(english).toEqual({ filter: 'english', free: false, category: 'english' });
    expect(landingHeading('es', english!, TODAY)).toBe('Eventos en inglés en Santiago');
    expect(landingHeading('en', english!, TODAY)).toBe('Events in English in Santiago');
  });

  it('has a subject for every category landing in both languages', () => {
    for (const { slug } of CATEGORY_LANDINGS) {
      for (const locale of ['es', 'en'] as const) {
        const heading = landingHeading(locale, resolveLanding(slug)!, TODAY);
        // A missing subject would fall back to the generic one.
        expect(heading, `${locale} ${slug}`).not.toMatch(/^(Panoramas|Things to do) (en|in)/);
      }
    }
  });
});

describe('landingCopy', () => {
  const shows = [
    { title: 'Inti-Illimani', isFree: false },
    { title: ' Concierto Navideño ', isFree: true },
    { title: 'Astro', isFree: false },
    { title: 'Kase.O', isFree: false },
  ];

  // The answers are counted off the listing itself, so they cannot claim more
  // than the grid under them shows.
  it('answers from what the page lists', () => {
    const copy = landingCopy('es', resolveLanding('conciertos', 'hoy')!, TODAY, shows);
    expect(copy.description).toContain('4 panoramas');
    expect(copy.questions[0].question).toBe(
      '¿Qué conciertos hay en Santiago hoy, 17 de diciembre?'
    );
    expect(copy.questions[0].answer).toBe(
      'Hay 4 en cartelera. Los más próximos: Inti-Illimani; Concierto Navideño; Astro.'
    );
    expect(copy.questions[1].answer).toContain('1 de los 4 son gratis');
  });

  it('drops the capital a subject starts with and keeps the ones inside it', () => {
    const copy = landingCopy('en', resolveLanding('english', 'hoy')!, TODAY, shows);
    expect(copy.questions[0].question).toContain('events in English');
  });

  it('does not ask whether anything is free on the free listing', () => {
    const copy = landingCopy('es', resolveLanding('gratis')!, TODAY, shows);
    expect(copy.questions.map((q) => q.question)).not.toContain('¿Hay opciones gratis?');
  });

  it('says so plainly when there is nothing listed', () => {
    const copy = landingCopy('es', resolveLanding('stand-up', 'hoy')!, TODAY, []);
    expect(copy.description).toContain('Todavía no hay panoramas');
    expect(copy.questions[0].answer).toContain('no hay ninguno');
    expect(copy.questions).toHaveLength(2);
  });
});

describe('what a landing tells a search engine', () => {
  it('lists its items in order, by name and address', () => {
    const data = itemListJsonLd('Conciertos en Santiago', [
      { name: 'Astro', url: 'https://dondego.cl/shows/astro-abc' },
      { name: 'Kase.O', url: 'https://dondego.cl/shows/kase-o-def' },
    ]);
    expect(data).toMatchObject({ '@type': 'ItemList', numberOfItems: 2 });
    expect(data.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Astro', url: 'https://dondego.cl/shows/astro-abc' },
      { '@type': 'ListItem', position: 2, name: 'Kase.O', url: 'https://dondego.cl/shows/kase-o-def' },
    ]);
  });

  it('repeats the questions as they are printed', () => {
    const data = faqJsonLd([{ question: '¿Dónde?', answer: 'Aquí.' }]);
    expect(data.mainEntity).toEqual([
      { '@type': 'Question', name: '¿Dónde?', acceptedAnswer: { '@type': 'Answer', text: 'Aquí.' } },
    ]);
  });

  it('puts the landings in the sitemap', () => {
    const original = process.env.NEXT_PUBLIC_SITE_URL;
    process.env.NEXT_PUBLIC_SITE_URL = 'https://dondego.cl';
    try {
      const urls = buildSitemap({ now: new Date(), events: [] }).map((entry) => entry.url);
      for (const path of ['/hoy', '/manana', '/esta-semana', '/gratis', '/gratis/hoy', '/conciertos']) {
        expect(urls).toContain(`https://dondego.cl${path}`);
      }
      // Listed once: /fin-de-semana is already there as a static route.
      expect(urls.filter((url) => url === 'https://dondego.cl/fin-de-semana')).toHaveLength(1);
    } finally {
      if (original === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = original;
    }
  });
});
