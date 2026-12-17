import { describe, expect, it } from 'vitest';
import { stripLocalePrefix } from '@/i18n/config';
import { localeAlternates, localePath } from '@/lib/seo';

// Every indexable page exists once per language: Spanish at the address the
// site has always had, English at the same path under /en. What a page says
// about that — its own canonical, and the list of its editions — is what lets
// a search engine index the English one as a translation instead of throwing
// it out as a copy of the Spanish one.

describe('localePath', () => {
  it('leaves the Spanish address as it is', () => {
    expect(localePath('/hoy', 'es')).toBe('/hoy');
    expect(localePath('/', 'es')).toBe('/');
  });

  it('puts another language in front of the path', () => {
    expect(localePath('/hoy', 'en')).toBe('/en/hoy');
    expect(localePath('/shows/la-traviata-abc123', 'en')).toBe('/en/shows/la-traviata-abc123');
  });

  it('gives the homepage no trailing slash', () => {
    expect(localePath('/', 'en')).toBe('/en');
  });
});

describe('localeAlternates', () => {
  it('names the page itself as canonical, in the language it was rendered in', () => {
    expect(localeAlternates('/conciertos', 'es').canonical).toBe('/conciertos');
    expect(localeAlternates('/conciertos', 'en').canonical).toBe('/en/conciertos');
  });

  it('lists every edition, the current one included', () => {
    // hreflang only counts when both pages name each other, so the list is
    // the same whichever edition prints it.
    const languages = { es: '/gratis/hoy', en: '/en/gratis/hoy', 'x-default': '/gratis/hoy' };
    expect(localeAlternates('/gratis/hoy', 'es').languages).toEqual(languages);
    expect(localeAlternates('/gratis/hoy', 'en').languages).toEqual(languages);
  });

  it('sends a reader of neither language to the Spanish homepage', () => {
    expect(localeAlternates('/', 'en').languages).toEqual({
      es: '/',
      en: '/en',
      'x-default': '/',
    });
  });
});

describe('stripLocalePrefix', () => {
  it('undoes localePath', () => {
    expect(stripLocalePrefix('/en/hoy')).toBe('/hoy');
    expect(stripLocalePrefix('/en')).toBe('/');
    expect(stripLocalePrefix('/es/lugares/teatro-municipal')).toBe('/lugares/teatro-municipal');
  });

  it('leaves an address that names no language alone', () => {
    expect(stripLocalePrefix('/hoy')).toBe('/hoy');
    expect(stripLocalePrefix('/')).toBe('/');
    // A word that merely starts like a language code is not one.
    expect(stripLocalePrefix('/encuentros')).toBe('/encuentros');
    expect(stripLocalePrefix('/events')).toBe('/events');
  });
});
