import { TopCategoryNav } from '@/components/home/TopCategoryNav';
import { WhereToGo } from '@/components/home/WhereToGo';
import { Mosaic, MOSAIC_SLOTS } from '@/components/home/Mosaic';
import { WeekendFeature } from '@/components/home/WeekendFeature';
import { getUpcomingShows } from '@/lib/data/shows';
import { selectMosaicEvents } from '@/lib/mosaic';
import { getActivePromotedTiles } from '@/lib/promotion/homepage';
import { LISTING_REVALIDATE_SECONDS } from '@/lib/data/cache';
import type { Locale } from '@/i18n/config';

// Generated once and served to everyone from the edge, rather than rendered per
// visitor. Nothing on this page is personal any more: the mosaic used to lead
// with a signed-in reader's followed venues and categories, which meant a
// `cookies()` read, which meant every visit went to a lambda and to the
// database. The catalogue behind it is rewritten by a daily cron, so the page
// is rebuilt on the same window the listing cache already uses.
export const revalidate = LISTING_REVALIDATE_SECONDS;

export default async function HomePage({ params }: { params: { locale: Locale } }) {
  const shows = await getUpcomingShows();
  // The page's events are chosen once, here, in the order they will render:
  // every event on the homepage is a different event, from a category no other
  // tile has taken. The blocks below are told what was spent rather than
  // picking again from the same listings.
  const mosaicEvents = selectMosaicEvents(shows, { limit: MOSAIC_SLOTS });
  // Paid homepage tile placements (approved/live, window covering now).
  // Positions without one keep the normal mosaic content.
  const promoted = Array.from((await getActivePromotedTiles()).values());

  return (
    <main>
      <TopCategoryNav locale={params.locale} />
      <WhereToGo locale={params.locale} />
      <Mosaic items={mosaicEvents} locale={params.locale} promoted={promoted} />
      {/* The weekend tiles pick up where the mosaic left off: a reader who sees
          one poster in the mosaic and the same poster again beside the weekend
          card learns nothing the second time. */}
      <WeekendFeature locale={params.locale} taken={mosaicEvents} />
    </main>
  );
}
