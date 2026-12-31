import { TopCategoryNav } from '@/components/home/TopCategoryNav';
import { WhereToGo } from '@/components/home/WhereToGo';
import { NewYearPoster } from '@/components/home/NewYearPoster';
import { Mosaic, MOSAIC_SLOTS } from '@/components/home/Mosaic';
import { WeekendFeature } from '@/components/home/WeekendFeature';
import { getUpcomingShows } from '@/lib/data/shows';
import { newYearNight, withNewYearCovers } from '@/lib/new-year';
import { selectMosaicEvents } from '@/lib/mosaic';
import { getActivePromotedTiles } from '@/lib/promotion/homepage';
import { prioritizeListedShows, type UserPreferences } from '@/lib/personalization';
import type { Locale } from '@/i18n/config';

// The homepage itself, drawn once and used by both editions of it: the public
// one, generated per language and served from the edge, and the personalized
// one a signed-in reader gets. The only difference between them is `prefs`,
// because personalization here is a reordering of the same catalogue — which is
// why the two can share everything else.
export async function HomeFeed({
  locale,
  prefs,
}: {
  locale: Locale;
  /** null for the public edition: no reader, so nothing to order by. */
  prefs: UserPreferences | null;
}) {
  // On the last days of December most of what is next is New Year's Eve, and
  // half of that comes without a poster: it gets the drawings of its own page.
  const shows = withNewYearCovers(await getUpcomingShows(), newYearNight(new Date()));
  // Followed venues lead, then followed categories, date order inside each
  // group. A no-op when the reader has saved no preferences.
  const ordered = prioritizeListedShows(shows, prefs);
  // The page's events are chosen once, here, in the order they will render:
  // every event on the homepage is a different event, from a category no other
  // tile has taken. The blocks below are told what was spent rather than
  // picking again from the same listings.
  const mosaicEvents = selectMosaicEvents(ordered, { limit: MOSAIC_SLOTS });
  // Paid homepage tile placements (approved/live, window covering now).
  // Positions without one keep the normal mosaic content.
  const promoted = Array.from((await getActivePromotedTiles()).values());

  return (
    <main>
      <TopCategoryNav locale={locale} />
      <WhereToGo locale={locale} />
      <NewYearPoster locale={locale} />
      <Mosaic items={mosaicEvents} locale={locale} promoted={promoted} />
      {/* The weekend tiles pick up where the mosaic left off: a reader who sees
          one poster in the mosaic and the same poster again beside the weekend
          card learns nothing the second time. */}
      <WeekendFeature locale={locale} taken={mosaicEvents} />
    </main>
  );
}
