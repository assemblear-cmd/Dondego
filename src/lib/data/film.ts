import { prisma } from '@/lib/prisma';
import { cachedListing } from '@/lib/data/cache';
import { filmDays, type FilmDay, type FilmRow } from '@/lib/film';

// Every row of one film, for the "where is it on" block of a film's page.
//
// A film's page is one row — one chain on one day — but the block answers for
// the film: all its rows are found by the key they share (lib/film.ts). The
// rows are cached like any listing; which sessions are still to come is
// decided afterwards, against the current time, so a cached answer never
// offers a session that has started.

/** How far back a row may have started and still hold sessions to come. */
const RUNNING_ROW_MS = 20 * 60 * 60 * 1000;
/** A film at three chains for a fortnight is ~40 rows; this is headroom. */
const FILM_ROW_LIMIT = 300;

async function loadFilmRows(key: string): Promise<FilmRow[]> {
  if (!key) return [];
  return prisma.show.findMany({
    where: {
      filmKey: key,
      isActive: true,
      startsAt: { gte: new Date(Date.now() - RUNNING_ROW_MS) },
    },
    orderBy: { startsAt: 'asc' },
    take: FILM_ROW_LIMIT,
    select: {
      id: true,
      title: true,
      startsAt: true,
      sourceUrl: true,
      venue: true,
      screenings: true,
      theater: { select: { name: true, slug: true, website: true, categories: true } },
    },
  });
}

const getFilmRows = cachedListing('film-rows', loadFilmRows);

/** Where and when a film is on from now, by day and cinema. */
export async function getFilmDays(key: string | null | undefined): Promise<FilmDay[]> {
  if (!key) return [];
  return filmDays(await getFilmRows(key), Date.now());
}
