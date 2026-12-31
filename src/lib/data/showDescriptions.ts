import { prisma } from '@/lib/prisma';

// The descriptions of the scraped shows, read once instead of by every listing.
//
// No listing prints a description. It is read to say what a show is — a film
// known by its credits, a talk held in English — and dropped before the listing
// is cached. It is also two thirds of what a listed row weighs: on 29 December
// 2026 the 868 rows on the site averaged 1,060 bytes, 702 of them description.
// Every calendar day, category and landing asked for its own copy. By estimate
// the listings came to more than the 5 GB a month the database's free plan lets
// out, and half of it was this text.
//
// So a listing asks for `updatedAt` instead, and the text is kept here until
// that says the row was written again. It is the whole text and not a verdict
// on it, so the rules that read it stay where they are and a new one needs
// nothing from this file. All of it together is about 600 KB.
//
// Kept in the process and not in Next's data cache, because the listings are
// themselves loaded inside `unstable_cache`, and an entry read from inside
// another is never looked up: Next runs the loader every time.
//
// Prisma moves `updatedAt` on every write. SQL typed by hand does not, so a
// description corrected that way has to set the column too.

type KeptDescription = { updatedAt: number; description: string | null };

const kept = new Map<string, KeptDescription>();

/**
 * How many are kept at most. Several times the catalogue, so that nothing on
 * the site is ever dropped; it is here because shows that are over are never
 * asked for again, and a process can live for months.
 */
export const MAX_KEPT_DESCRIPTIONS = 5000;

function keep(id: string, entry: KeptDescription): void {
  // Written again, an entry goes to the end, so the first one is the oldest.
  kept.delete(id);
  kept.set(id, entry);
  if (kept.size > MAX_KEPT_DESCRIPTIONS) {
    const oldest = kept.keys().next().value;
    if (oldest !== undefined) kept.delete(oldest);
  }
}

/** Test-only helper: forget every description. */
export function clearKeptDescriptions(): void {
  kept.clear();
}

/**
 * The same rows with their description in place of `updatedAt`, asking the
 * database only for those written since they were last read.
 */
export async function withDescriptions<Row extends { id: string; updatedAt: Date }>(
  rows: Row[]
): Promise<(Omit<Row, 'updatedAt'> & { description: string | null })[]> {
  const descriptions = new Map<string, string | null>();
  const unread: string[] = [];
  for (const { id, updatedAt } of rows) {
    const entry = kept.get(id);
    if (entry?.updatedAt === updatedAt.getTime()) descriptions.set(id, entry.description);
    else unread.push(id);
  }

  if (unread.length > 0) {
    const read = await prisma.show.findMany({
      where: { id: { in: unread } },
      // The row may have been written since the listing read it, so the text is
      // kept under the date it came with and not under the listing's.
      select: { id: true, description: true, updatedAt: true },
    });
    for (const { id, description, updatedAt } of read) {
      descriptions.set(id, description);
      keep(id, { updatedAt: updatedAt.getTime(), description });
    }
  }

  return rows.map(({ updatedAt: _updatedAt, ...row }) => ({
    ...row,
    description: descriptions.get(row.id) ?? null,
  }));
}
