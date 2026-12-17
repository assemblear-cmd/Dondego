import { listedShowInCategory } from '@/lib/data/categoryCounts';
import {
  getShowsForDate,
  getWeekendShows,
  searchListedShows,
  type ListedShow,
} from '@/lib/data/shows';
import { landingWindow, windowDayKeys, type Landing } from '@/lib/landings';

// What a landing page lists.
//
// No query of its own: every landing is a view of a listing the site already
// loads and caches — a day, the weekend, everything upcoming — narrowed in
// memory. That keeps a landing in exact agreement with the calendar page for
// the same day (same rows, same rules about what is listable), and it means
// sixty new addresses add no new kind of load on the database.

/** Free as the tiles print it: a zero price, or a source that says so. */
export function isFreeListing(show: Pick<ListedShow, 'isFree'>): boolean {
  return show.isFree === true;
}

async function showsInPeriod(landing: Landing, todayKey: string): Promise<ListedShow[]> {
  if (!landing.period) return searchListedShows({ category: landing.category });
  if (landing.period === 'fin-de-semana') return getWeekendShows();

  const days = await Promise.all(
    windowDayKeys(landingWindow(landing.period, todayKey)).map((key) => getShowsForDate(key))
  );
  // A run that spans several days is on each of them; it is listed once, on
  // the first day it appears.
  const seen = new Set<string>();
  return days.flat().filter((show) => (seen.has(show.id) ? false : (seen.add(show.id), true)));
}

export async function getLandingShows(landing: Landing, todayKey: string): Promise<ListedShow[]> {
  const shows = await showsInPeriod(landing, todayKey);
  return shows.filter(
    (show) =>
      // The rule the category chips count with everywhere else, so a landing
      // and a filtered calendar day never disagree about what a concert is.
      (!landing.category || listedShowInCategory(show, landing.category)) &&
      (!landing.free || isFreeListing(show))
  );
}
