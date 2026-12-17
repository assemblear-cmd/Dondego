// The address of a scraped listing's page: /shows/<words-of-the-title>-<id>.
//
// The words are for the reader and the search engine; the id is what the page
// is actually found by. Nothing is stored: the slug is recomputed from the
// title each time, and the route redirects any other spelling of the same id
// to the current one. So a title the source later corrects moves the page to
// its new address by itself, and the bare /shows/<id> links that were already
// out in the world keep landing.
//
// Kept free of Prisma and of the listing types so the sitemap and the
// structured data can build addresses without pulling a database in.

/** Long enough for a title to be recognisable, short enough to read in a result. */
export const SHOW_SLUG_MAX_LENGTH = 60;

/** The title as lowercase ASCII words joined by hyphens; '' when nothing survives. */
export function showSlug(title: string): string {
  const words = title
    .normalize('NFKD')
    // Combining marks left behind by the decomposition: "función" → "funcion".
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (words.length <= SHOW_SLUG_MAX_LENGTH) return words;

  // Cut at a word boundary where there is one, so the address never ends in
  // half a word.
  const cut = words.slice(0, SHOW_SLUG_MAX_LENGTH);
  const lastHyphen = cut.lastIndexOf('-');
  const whole = words[SHOW_SLUG_MAX_LENGTH] === '-' || lastHyphen <= 0 ? cut : cut.slice(0, lastHyphen);
  return whole.replace(/-+$/, '');
}

/**
 * The DondeGO page for a scraped show.
 *
 * The id is read back as everything after the last hyphen, so an id that
 * itself contains one (only hand-written fixtures do; real ids are cuids) gets
 * the bare address instead of one that could not be resolved.
 */
export function showDetailHref(show: { id: string; title?: string | null }): string {
  const slug = show.title ? showSlug(show.title) : '';
  return slug && !show.id.includes('-') ? `/shows/${slug}-${show.id}` : `/shows/${show.id}`;
}

/** The id inside a /shows/<segment> path segment, slugged or bare. */
export function showIdFromSegment(segment: string): string {
  const cut = segment.lastIndexOf('-');
  return cut < 0 ? segment : segment.slice(cut + 1);
}
