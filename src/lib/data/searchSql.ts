import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

// The database half of the site search: which rows contain the words typed.
//
// Postgres `ILIKE` is case-insensitive but not accent-insensitive, and the same
// event reaches us spelled both ways ("Danzas sinfónicas" from the Municipal,
// "Concierto Sinfonico" from Ticketplus). `unaccent` is an extension this
// database does not have, so the folding is done with `translate()`, which is
// core Postgres and needs no migration. It mirrors `foldSearchText` in
// src/lib/search-text.ts — keep the two character sets in step.
//
// Only ids come back. Everything else about a listing — whether it is still
// active, in the date window, in the category, in the city — stays in the
// Prisma queries that own those rules, so the search cannot drift away from
// what the listings show.

const ACCENTED = 'áàâäãåéèêëíìîïóòôöõúùûüñçÁÀÂÄÃÅÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇ';
const FOLDED = 'aaaaaaeeeeiiiiooooouuuuncAAAAAAEEEEIIIIOOOOOUUUUNC';

/**
 * How many matching ids a single search may carry into the listing query. The
 * whole catalogue is a few hundred rows, so this is a runaway guard rather
 * than a real page size; the caller's own `take` decides what gets rendered.
 */
export const SEARCH_ID_LIMIT = 2000;

/**
 * `%` and `_` are LIKE wildcards. A reader typing them means the characters,
 * so they are escaped with the backslash Postgres uses by default.
 */
function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, '\\$&')}%`;
}

/** `expr`, folded the way the query terms are. */
function folded(expr: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`translate(lower(${expr}), ${ACCENTED}, ${FOLDED})`;
}

/** Every term has to appear in the row — see `matchesSearchTerms`. */
function allTermsMatch(haystack: Prisma.Sql, terms: readonly string[]): Prisma.Sql {
  return Prisma.join(
    terms.map((term) => Prisma.sql`${folded(haystack)} LIKE ${likePattern(term)}`),
    ' AND '
  );
}

/** Ids of scraped shows whose text carries every term. */
export async function searchShowIds(terms: readonly string[]): Promise<string[]> {
  if (terms.length === 0) return [];

  const haystack = Prisma.sql`
    concat_ws(' ', s."title", s."description", s."venue", t."name")`;

  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT s."id"
    FROM "Show" s
    JOIN "Theater" t ON t."id" = s."theaterId"
    WHERE s."isActive" = true AND ${allTermsMatch(haystack, terms)}
    LIMIT ${Prisma.raw(String(SEARCH_ID_LIMIT))}`;

  return rows.map((row) => row.id);
}

/** Ids of native DondeGO events whose text carries every term. */
export async function searchEventIds(terms: readonly string[]): Promise<string[]> {
  if (terms.length === 0) return [];

  const haystack = Prisma.sql`
    concat_ws(' ', e."title", e."description", e."venue", e."city", e."address")`;

  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT e."id"
    FROM "Event" e
    WHERE ${allTermsMatch(haystack, terms)}
    LIMIT ${Prisma.raw(String(SEARCH_ID_LIMIT))}`;

  return rows.map((row) => row.id);
}
