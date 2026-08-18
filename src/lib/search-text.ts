// How the site search compares text.
//
// The same event is written both ways across our sources: Teatro Municipal
// publishes "Danzas sinfónicas", Ticketplus strips the accents off the very
// same word ("Concierto Sinfonico"). A reader who types either spelling has to
// reach both, so every comparison runs over a folded form — lowercase, Unicode
// decomposed, diacritics dropped.
//
// The SQL half of the search folds the same way with `translate()` (see
// src/lib/data/searchSql.ts). The two must stay in step: if a character is
// added to one, add it to the other.

export function foldSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * The words a query is made of, folded and de-duplicated. A blank query yields
 * no terms, which callers read as "no text filter" rather than "matches
 * nothing".
 */
export function searchTerms(query: string | null | undefined): string[] {
  const folded = foldSearchText((query ?? '').trim());
  if (!folded) return [];
  return [...new Set(folded.split(/\s+/).filter(Boolean))];
}

/**
 * Every term has to appear somewhere in the row — "teatro municipal" means
 * both words, not either, which is what a reader narrowing a search expects.
 * Fields are folded here, so callers pass them raw.
 */
export function matchesSearchTerms(
  fields: (string | null | undefined)[],
  terms: readonly string[]
): boolean {
  if (terms.length === 0) return true;
  const haystack = foldSearchText(fields.filter(Boolean).join(' '));
  return terms.every((term) => haystack.includes(term));
}
