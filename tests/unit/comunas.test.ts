import { describe, expect, it } from 'vitest';
import {
  COMUNAS,
  FEATURED_COMUNAS,
  comunaBySlug,
  comunaFromText,
  comunaInName,
  placeComuna,
} from '@/lib/comunas';
import { isCheapShow } from '@/lib/event-vibes';
import { landingBreadcrumbs, landingCopy, landingHeading } from '@/lib/landing-copy';
import {
  CATEGORY_LANDINGS,
  CHEAP_LANDING,
  LANDING_PERIODS,
  landingPath,
  resolveLanding,
  sitemapLandingPaths,
} from '@/lib/landings';
import { STATIC_ROUTES, sitemapSections } from '@/lib/seo';

// Thursday. The weekend that follows is the 19th and 20th.
const TODAY = '2026-12-17';

describe('the comunas with an address', () => {
  it('gives each one a slug, once, and none that another page already has', () => {
    const slugs = COMUNAS.map((comuna) => comuna.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    // /[landing] sees only what no named route and no other landing claimed.
    const taken = new Set<string>([
      ...LANDING_PERIODS,
      'gratis',
      CHEAP_LANDING,
      ...CATEGORY_LANDINGS.map((entry) => entry.slug),
      ...STATIC_ROUTES.map((route) => route.path.slice(1)),
      'lugares',
      'shows',
      'login',
      'register',
      'en',
    ]);
    for (const slug of slugs) expect(taken.has(slug), slug).toBe(false);
  });

  it('links only real comunas from the footer', () => {
    for (const slug of FEATURED_COMUNAS) expect(comunaBySlug(slug), slug).not.toBeNull();
  });
});

describe('reading a comuna', () => {
  it('reads it off a platform’s tail however it is spelled', () => {
    expect(comunaFromText('Ñuñoa')).toBe('nunoa');
    expect(comunaFromText('NUNOA')).toBe('nunoa');
    expect(comunaFromText('Estación Central')).toBe('estacion-central');
    expect(comunaFromText('Santiago Centro')).toBe('santiago-centro');
    // As a venue's tail, bare "Santiago" is the comuna.
    expect(comunaFromText('Santiago')).toBe('santiago-centro');
  });

  it('takes the whole text or nothing', () => {
    expect(comunaFromText('Cerca de Providencia')).toBeNull();
    expect(comunaFromText('Valparaíso')).toBeNull();
    expect(comunaFromText(null)).toBeNull();
  });

  it('reads it out of a venue’s name when the name spells it out', () => {
    expect(comunaInName('Teatro Municipal de Las Condes')).toBe('las-condes');
    expect(comunaInName('Sambolio Peñalolen')).toBe('penalolen');
    expect(comunaInName('Novotel Santiago Providencia')).toBe('providencia');
    expect(comunaInName('Hotel Mercure Santiago Centro')).toBe('santiago-centro');
  });

  // The names that mislead. A hotel "… Santiago" can be anywhere; Parque
  // Quinta Normal is in Santiago Centro and the UC's San Joaquín campus in
  // Macul.
  it('does not guess from a name that could mean something else', () => {
    expect(comunaInName('DoubleTree by Hilton Hotel Santiago')).toBeNull();
    expect(comunaInName('Parque Quinta Normal')).toBeNull();
    expect(comunaInName('Campus San Joaquín UC')).toBeNull();
    expect(comunaInName('Club San Miguel')).toBeNull();
    // Whole words only.
    expect(comunaInName('Recoletana')).toBeNull();
  });

  it('knows the venues that never say where they are', () => {
    expect(placeComuna({ slug: 'gam', name: 'Centro Cultural Gabriela Mistral (GAM)' })).toBe(
      'santiago-centro'
    );
    expect(placeComuna({ slug: 'teatro-uc', name: 'Teatro UC (Universidad Católica)' })).toBe(
      'nunoa'
    );
    // Named after one comuna, standing in another: the table is what is right.
    expect(placeComuna({ slug: 'parque-padre-hurtado', name: 'Parque Padre Hurtado' })).toBe(
      'la-reina'
    );
  });

  it('falls back to what the listings say, then to the name, then to nothing', () => {
    expect(placeComuna({ slug: 'freedom', name: 'Freedom', comuna: 'Recoleta' })).toBe('recoleta');
    expect(placeComuna({ slug: 'kutral-penaflor', name: 'Kütral Peñaflor' })).toBe('penaflor');
    expect(placeComuna({ slug: 'casa-sanz', name: 'Casa Sanz' })).toBeNull();
  });
});

describe('a comuna’s landing', () => {
  it('is an address on its own and at a moment', () => {
    expect(resolveLanding('providencia')).toEqual({
      filter: 'providencia',
      free: false,
      comuna: 'providencia',
    });
    expect(resolveLanding('nunoa', 'hoy')).toMatchObject({ comuna: 'nunoa', period: 'hoy' });
    expect(landingPath(resolveLanding('las-condes', 'fin-de-semana')!)).toBe(
      '/las-condes/fin-de-semana'
    );
  });

  it('is not an address for a comuna the site does not cover, or in the other order', () => {
    expect(resolveLanding('alhue')).toBeNull();
    expect(resolveLanding('santiago')).toBeNull();
    expect(resolveLanding('hoy', 'providencia')).toBeNull();
  });

  // "Panoramas en Providencia" is the search; nobody adds "Santiago" to it.
  it('is headed by the comuna, not the city', () => {
    expect(landingHeading('es', resolveLanding('providencia')!, TODAY)).toBe(
      'Panoramas en Providencia'
    );
    expect(landingHeading('es', resolveLanding('nunoa', 'hoy')!, TODAY)).toBe(
      'Panoramas en Ñuñoa hoy, 17 de diciembre'
    );
    expect(landingHeading('en', resolveLanding('las-condes')!, TODAY)).toBe(
      'Things to do in Las Condes'
    );
  });

  it('asks its question about the comuna', () => {
    const copy = landingCopy('es', resolveLanding('providencia')!, TODAY, [
      { title: 'Astro', isFree: false },
    ]);
    expect(copy.questions[0].question).toBe('¿Qué panoramas hay en Providencia?');
  });

  it('sits under the comuna’s own page when narrowed to a moment', () => {
    const trail = landingBreadcrumbs('es', resolveLanding('providencia', 'hoy')!, TODAY);
    expect(trail.map((crumb) => crumb.path)).toEqual(['/', '/providencia', '/providencia/hoy']);
    expect(trail[1].name).toBe('Providencia');
  });

  // An empty landing marks itself noindex, so the sitemap must not offer one.
  it('is in the sitemap only while it has something on', () => {
    const urls = (comunas: string[]) =>
      sitemapSections({ now: new Date(`${TODAY}T15:00:00Z`), events: [], comunas }).pages.map(
        (entry) => entry.url
      );
    expect(urls(['providencia'])).toContain('https://dondego.cl/providencia');
    expect(urls(['providencia'])).not.toContain('https://dondego.cl/nunoa');
    expect(urls([])).not.toContain('https://dondego.cl/providencia');
    expect(sitemapLandingPaths()).not.toContain('/providencia');
  });
});

describe('the landing for less than $10.000', () => {
  it('is an address on its own and at a moment', () => {
    expect(resolveLanding(CHEAP_LANDING)).toEqual({
      filter: CHEAP_LANDING,
      free: false,
      cheap: true,
    });
    expect(landingPath(resolveLanding(CHEAP_LANDING, 'hoy')!)).toBe('/menos-de-10000/hoy');
    expect(sitemapLandingPaths()).toContain('/menos-de-10000');
    expect(sitemapLandingPaths()).toContain('/menos-de-10000/fin-de-semana');
  });

  it('says the price in its heading', () => {
    expect(landingHeading('es', resolveLanding(CHEAP_LANDING, 'hoy')!, TODAY)).toBe(
      'Panoramas por menos de $10.000 en Santiago hoy, 17 de diciembre'
    );
    expect(landingHeading('en', resolveLanding(CHEAP_LANDING)!, TODAY)).toBe(
      'Things to do for under CLP 10,000 in Santiago'
    );
  });

  // The same rule as the homepage collection: free, or a parsed peso price.
  // A price that never became a number is not a promise the page can keep.
  it('lists what is free, and nothing whose price was never parsed', () => {
    const show = { isFree: false, priceText: null, priceCents: null, currency: 'CLP' };
    expect(isCheapShow({ ...show, isFree: true })).toBe(true);
    expect(isCheapShow({ ...show, priceText: 'Desde $8.000' })).toBe(false);
    expect(isCheapShow({ ...show, priceCents: 500, currency: 'USD' })).toBe(false);
  });
});
