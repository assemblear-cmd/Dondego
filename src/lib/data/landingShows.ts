import { listedShowInCategory } from '@/lib/data/categoryCounts';
import { getComunaResolver } from '@/lib/data/places';
import {
  SEARCH_RESULT_LIMIT,
  getAllUpcomingShows,
  getShowsForDate,
  getWeekendShows,
  type ListedShow,
} from '@/lib/data/shows';
import { isCheapShow } from '@/lib/event-vibes';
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
  // The whole catalogue, narrowed afterwards. It used to be the search's
  // nearest 200, and everything but a category was then picked out of those: a
  // comuna whose first event was the 201st had an empty page, which marked
  // itself noindex while the sitemap was sending crawlers to it.
  if (!landing.period) return getAllUpcomingShows();
  if (landing.period === 'fin-de-semana') return getWeekendShows();

  const days = await Promise.all(
    windowDayKeys(landingWindow(landing.period, todayKey)).map((key) => getShowsForDate(key))
  );
  // A run that spans several days is on each of them; it is listed once, on
  // the first day it appears.
  const seen = new Set<string>();
  return days.flat().filter((show) => (seen.has(show.id) ? false : (seen.add(show.id), true)));
}

/**
 * How many tiles a landing draws at most. The page is one long grid, and past
 * this it weighs more than a phone should be asked to load.
 */
export const LANDING_LIMIT = SEARCH_RESULT_LIMIT;

/** What a landing's filter keeps, given a way to tell which comuna a show is in. */
function matchesLanding(
  show: ListedShow,
  landing: Landing,
  comunaOf: Awaited<ReturnType<typeof getComunaResolver>> | null
): boolean {
  return (
    // The rule the category chips count with everywhere else, so a landing
    // and a filtered calendar day never disagree about what a concert is.
    (!landing.category || listedShowInCategory(show, landing.category)) &&
    (!landing.free || isFreeListing(show)) &&
    // The homepage's "Menos de $10.000" collection asks the same question.
    (!landing.cheap || isCheapShow(show)) &&
    (!comunaOf || comunaOf(show) === landing.comuna)
  );
}

export async function getLandingShows(landing: Landing, todayKey: string): Promise<ListedShow[]> {
  const [shows, comunaOf] = await Promise.all([
    showsInPeriod(landing, todayKey),
    // Only a comuna's page needs to know where anything is.
    landing.comuna ? getComunaResolver() : null,
  ]);
  return shows.filter((show) => matchesLanding(show, landing, comunaOf)).slice(0, LANDING_LIMIT);
}

/**
 * How many listings a landing with no moment in it shows, given the catalogue
 * it reads. The menus print this beside the link, so it is worked out by the
 * page's own rule and stops where the page does.
 */
export function landingCount(
  shows: ListedShow[],
  landing: Pick<Landing, 'free' | 'cheap' | 'category'>
): number {
  return Math.min(shows.filter((show) => matchesLanding(show, landing, null)).length, LANDING_LIMIT);
}

/**
 * The comunas with something coming up, busiest first. It is what a comuna's
 * page offers as its neighbours and what the sitemap lists — a comuna with
 * nothing on has an address all the same, but nobody is pointed at it.
 */
export async function getComunaCounts(): Promise<{ slug: string; count: number }[]> {
  const [shows, comunaOf] = await Promise.all([getAllUpcomingShows(), getComunaResolver()]);
  const counts = new Map<string, number>();
  for (const show of shows) {
    const comuna = comunaOf(show);
    if (comuna) counts.set(comuna, (counts.get(comuna) ?? 0) + 1);
  }
  return Array.from(counts, ([slug, count]) => ({ slug, count })).sort(
    (a, b) => b.count - a.count || a.slug.localeCompare(b.slug)
  );
}
