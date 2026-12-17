import { describe, expect, it } from 'vitest';
import { isShowOver } from '@/lib/data/showQuery';
import { buildSitemap } from '@/lib/seo';
import {
  SHOW_SLUG_MAX_LENGTH,
  showDetailHref,
  showIdFromSegment,
  showSlug,
} from '@/lib/show-slug';
import { showJsonLd } from '@/lib/structured-data';

const ID = 'cmxqd0jk40099rko445umw4r7';

describe('showSlug', () => {
  it('turns a title into lowercase words joined by hyphens', () => {
    expect(showSlug('Prima Facie - Festival Solo Zoco')).toBe('prima-facie-festival-solo-zoco');
  });

  it('keeps the letters under Spanish accents and drops everything else', () => {
    expect(showSlug('Función de Año Nuevo: ¡Ñuñoa!')).toBe('funcion-de-ano-nuevo-nunoa');
    expect(showSlug('🎊 AÑO NUEVO SUBTE 2027 🎊')).toBe('ano-nuevo-subte-2027');
  });

  it('is empty when the title has no letters or digits to offer', () => {
    expect(showSlug('🎵 ★ 🎵')).toBe('');
  });

  it('stops at a word boundary instead of mid-word', () => {
    const slug = showSlug(
      'Concierto de la Orquesta Sinfónica Nacional de Chile en el Teatro Universidad'
    );
    expect(slug.length).toBeLessThanOrEqual(SHOW_SLUG_MAX_LENGTH);
    expect(slug).toBe('concierto-de-la-orquesta-sinfonica-nacional-de-chile-en-el');
  });

  it('cuts a single over-long word rather than returning nothing', () => {
    expect(showSlug('a'.repeat(90))).toBe('a'.repeat(SHOW_SLUG_MAX_LENGTH));
  });
});

describe('showDetailHref', () => {
  it('puts the title in front of the id', () => {
    expect(showDetailHref({ id: ID, title: 'KOKOROKO' })).toBe(`/shows/kokoroko-${ID}`);
  });

  it('is the bare id when the title leaves no words', () => {
    expect(showDetailHref({ id: ID, title: '🎵' })).toBe(`/shows/${ID}`);
    expect(showDetailHref({ id: ID })).toBe(`/shows/${ID}`);
  });

  // The id is read back as the last hyphen-separated part, so an id with a
  // hyphen of its own must not be given an address that cannot be resolved.
  it('is the bare id when the id itself contains a hyphen', () => {
    expect(showDetailHref({ id: 'show-1', title: 'Hamlet' })).toBe('/shows/show-1');
  });
});

describe('showIdFromSegment', () => {
  it('reads the id back out of every address showDetailHref builds', () => {
    for (const title of ['KOKOROKO', 'Prima Facie - Festival Solo Zoco', '🎵', 'C5: El cisne | 2027']) {
      const segment = showDetailHref({ id: ID, title }).slice('/shows/'.length);
      expect(showIdFromSegment(segment)).toBe(ID);
    }
  });

  // What was indexed and shared before addresses had words in them.
  it('takes a bare id as it is', () => {
    expect(showIdFromSegment(ID)).toBe(ID);
  });

  it('ignores whatever words precede the id, so a renamed show still resolves', () => {
    expect(showIdFromSegment(`an-old-title-${ID}`)).toBe(ID);
  });
});

describe('the address of a listing', () => {
  const show = { id: ID, title: 'Ludovico Einaudi' };
  const expected = `https://dondego.cl/shows/ludovico-einaudi-${ID}`;

  // One spelling everywhere: a sitemap or a schema.org `url` that named the
  // bare id would point search engines at an address that only redirects.
  it('is the same in the sitemap and in the structured data', () => {
    const original = process.env.NEXT_PUBLIC_SITE_URL;
    process.env.NEXT_PUBLIC_SITE_URL = 'https://dondego.cl';
    try {
      const urls = buildSitemap({ now: new Date(), events: [], shows: [show] }).map((e) => e.url);
      expect(urls).toContain(expected);

      const data = showJsonLd({
        ...show,
        startsAt: new Date('2027-03-10T00:00:00.000Z'),
        endsAt: null,
        description: null,
        venue: null,
        city: 'Santiago',
        priceText: null,
        priceCents: null,
        currency: 'CLP',
        sourceUrl: 'https://tickets.example/einaudi',
        imageUrl: null,
        theater: { name: 'Santander Arena' },
      })!;
      expect(data.url).toBe(expected);
    } finally {
      if (original === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = original;
    }
  });
});

describe('isShowOver', () => {
  const now = new Date('2026-12-17T12:00:00.000Z');
  const before = new Date('2026-12-16T23:00:00.000Z');
  const after = new Date('2026-12-18T23:00:00.000Z');

  it('goes by the end of a run, not its opening night', () => {
    expect(isShowOver({ startsAt: before, endsAt: after }, now)).toBe(false);
    expect(isShowOver({ startsAt: before, endsAt: before }, now)).toBe(true);
  });

  it('goes by the start when no end was recorded', () => {
    expect(isShowOver({ startsAt: before, endsAt: null }, now)).toBe(true);
    expect(isShowOver({ startsAt: after }, now)).toBe(false);
  });

  // No date, no verdict: calling it finished would be inventing one.
  it('never calls an undated show over', () => {
    expect(isShowOver({ startsAt: null, endsAt: null }, now)).toBe(false);
  });
});
