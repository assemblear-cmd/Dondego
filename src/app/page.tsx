import { TopCategoryNav } from '@/components/home/TopCategoryNav';
import { WhereToGo } from '@/components/home/WhereToGo';
import { Mosaic, MOSAIC_SLOTS } from '@/components/home/Mosaic';
import { WeekendFeature } from '@/components/home/WeekendFeature';
import { getCurrentUser } from '@/lib/auth';
import { getUpcomingShows } from '@/lib/data/shows';
import { selectMosaicEvents } from '@/lib/mosaic';
import { getUserPreferences, prioritizeListedShows } from '@/lib/personalization';
import { getActivePromotedTiles } from '@/lib/promotion/homepage';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const shows = await getUpcomingShows();
  // Signed-in visitors get their onboarding picks first: followed venues and
  // categories lead the mosaic, date order otherwise.
  const user = await getCurrentUser();
  const prefs = user ? await getUserPreferences(user.id) : null;
  const personalizedShows = prioritizeListedShows(shows, prefs);
  // The page's events are chosen once, here, in the order they will render:
  // every event on the homepage is a different event, from a category no other
  // tile has taken. The blocks below are told what was spent rather than
  // picking again from the same listings.
  const mosaicEvents = selectMosaicEvents(personalizedShows, { limit: MOSAIC_SLOTS });
  // Paid homepage tile placements (approved/live, window covering now).
  // Positions without one keep the normal mosaic content.
  const promoted = Array.from((await getActivePromotedTiles()).values());

  return (
    <main>
      <TopCategoryNav />
      <WhereToGo />
      <Mosaic items={mosaicEvents} promoted={promoted} />
      {/* The weekend tiles pick up where the mosaic left off: a reader who sees
          one poster in the mosaic and the same poster again beside the weekend
          card learns nothing the second time. */}
      <WeekendFeature taken={mosaicEvents} />
    </main>
  );
}
