import { describe, expect, it } from 'vitest';
import { foldSearchText, matchesSearchTerms, searchTerms } from '@/lib/search-text';

describe('foldSearchText', () => {
  it('drops accents and case', () => {
    expect(foldSearchText('Sinfónica')).toBe('sinfonica');
    expect(foldSearchText('ÓPERA Ñuñoa')).toBe('opera nunoa');
  });

  it('leaves unaccented text alone', () => {
    expect(foldSearchText('Concierto')).toBe('concierto');
  });
});

describe('searchTerms', () => {
  it('splits on whitespace and de-duplicates', () => {
    expect(searchTerms('  Teatro   Municipal teatro ')).toEqual(['teatro', 'municipal']);
  });

  it('reads a blank query as no filter at all', () => {
    expect(searchTerms('   ')).toEqual([]);
    expect(searchTerms(undefined)).toEqual([]);
    expect(searchTerms(null)).toEqual([]);
  });
});

describe('matchesSearchTerms', () => {
  // The bug this search was rebuilt for: the reader types the accented
  // spelling, the source stored the bare one — and the other way round.
  it('matches across spellings in both directions', () => {
    expect(matchesSearchTerms(['Concierto Sinfonico'], searchTerms('Sinfónico'))).toBe(true);
    expect(matchesSearchTerms(['Danzas sinfónicas'], searchTerms('sinfonicas'))).toBe(true);
    expect(matchesSearchTerms(['Danzas sinfónicas'], searchTerms('SINFÓNICAS'))).toBe(true);
  });

  it('requires every term, not just one', () => {
    expect(
      matchesSearchTerms(['Teatro Municipal de Santiago'], searchTerms('teatro santiago'))
    ).toBe(true);
    expect(
      matchesSearchTerms(['Teatro Municipal de Santiago'], searchTerms('teatro valparaiso'))
    ).toBe(false);
  });

  it('searches every field it is given, ignoring the empty ones', () => {
    expect(matchesSearchTerms(['Appassionato', null, 'Ticketplus'], searchTerms('ticketplus'))).toBe(
      true
    );
  });

  it('matches everything when there is no query', () => {
    expect(matchesSearchTerms(['whatever'], [])).toBe(true);
  });
});
