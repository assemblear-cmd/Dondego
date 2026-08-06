import {
  baseSourceSlug,
  hostLabel,
  htmlTitle,
  nameFromTitle,
  parseLocationCategories,
  parseSourceUrl,
  slugify,
} from '@/lib/data/sourceInput';

describe('parseSourceUrl', () => {
  it('accepts a bare domain and stores it as an https origin', () => {
    expect(parseSourceUrl('  teatromori.com  ')).toEqual({ ok: true, url: 'https://teatromori.com' });
  });

  it('keeps the listing path and query, drops the fragment', () => {
    expect(parseSourceUrl('https://gam.cl/es/que-hacer-en-gam/?page=2#agenda')).toEqual({
      ok: true,
      url: 'https://gam.cl/es/que-hacer-en-gam/?page=2',
    });
  });

  it('normalizes host case and a trailing root slash to one stored form', () => {
    const bare = parseSourceUrl('https://WWW.Municipal.cl/');
    expect(bare).toEqual({ ok: true, url: 'https://www.municipal.cl' });
    expect(parseSourceUrl('www.municipal.cl')).toEqual(bare);
  });

  it('rejects an empty link', () => {
    expect(parseSourceUrl('   ').ok).toBe(false);
  });

  it('rejects non-http protocols', () => {
    expect(parseSourceUrl('ftp://teatro.cl').ok).toBe(false);
    expect(parseSourceUrl('javascript:alert(1)').ok).toBe(false);
  });

  it('rejects hosts the scraper must never fetch', () => {
    // The URL is fetched server-side, so LAN names and bare IPs stay out.
    expect(parseSourceUrl('http://localhost:3000/events').ok).toBe(false);
    expect(parseSourceUrl('http://192.168.0.10/').ok).toBe(false);
    expect(parseSourceUrl('http://nas.local/agenda').ok).toBe(false);
    expect(parseSourceUrl('http://intranet/agenda').ok).toBe(false);
  });
});

describe('slugify / baseSourceSlug', () => {
  it('folds diacritics and punctuation', () => {
    expect(slugify('Teatro Municipal de Ñuñoa')).toBe('teatro-municipal-de-nunoa');
  });

  it('uses the domain minus its TLD when no name is given', () => {
    expect(baseSourceSlug('https://www.gam.cl/es/que-hacer-en-gam/')).toBe('gam');
    expect(baseSourceSlug('https://teatrouc.uc.cl/wp-json')).toBe('teatrouc-uc');
  });

  it('prefers the given name, which beats a multi-tenant host', () => {
    expect(baseSourceSlug('https://www.instagram.com/culturanunoa/', 'Teatro Ñuñoa')).toBe(
      'teatro-nunoa'
    );
  });
});

describe('htmlTitle / nameFromTitle', () => {
  it('reads and decodes the page title', () => {
    expect(htmlTitle('<html><head><title>  Teatro &amp; Danza\n</title></head>')).toBe(
      'Teatro & Danza'
    );
    expect(htmlTitle('<html><head></head><body>no title</body></html>')).toBeNull();
  });

  it('drops the listing-page half of a title', () => {
    expect(nameFromTitle('Cartelera | Teatro Mori')).toBe('Teatro Mori');
    expect(nameFromTitle('Centro GAM – Agenda')).toBe('Centro GAM');
  });

  it('keeps a title that is one plain name', () => {
    expect(nameFromTitle('Teatro Municipal de Santiago')).toBe('Teatro Municipal de Santiago');
  });

  it('returns null when there is no title to work from', () => {
    expect(nameFromTitle(null)).toBeNull();
    expect(nameFromTitle('')).toBeNull();
  });
});

describe('parseLocationCategories', () => {
  it('keeps known slugs only', () => {
    expect(parseLocationCategories(['teatro', 'not-a-category', 'club'])).toEqual([
      'teatro',
      'club',
    ]);
  });

  it('falls back to otros', () => {
    expect(parseLocationCategories([])).toEqual(['otros']);
    expect(parseLocationCategories(undefined)).toEqual(['otros']);
    expect(parseLocationCategories(['nope'])).toEqual(['otros']);
  });
});

describe('hostLabel', () => {
  it('is the host without www, used as the last-resort name', () => {
    expect(hostLabel('https://www.teatrodelpuente.cl/cartelera')).toBe('teatrodelpuente.cl');
  });
});
