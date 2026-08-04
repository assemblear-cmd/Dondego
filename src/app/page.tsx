import { TopCategoryNav } from '@/components/home/TopCategoryNav';
import { WhereToGo } from '@/components/home/WhereToGo';
import { Mosaic, mosaicShowIds } from '@/components/home/Mosaic';
import { WeekendFeature } from '@/components/home/WeekendFeature';
import { getCurrentUser } from '@/lib/auth';
import { getUpcomingShows } from '@/lib/data/shows';
import { getLikedKeys } from '@/lib/likes';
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
  // Paid homepage tile placements (approved/live, window covering now).
  // Positions without one keep the normal mosaic content.
  const promoted = Array.from((await getActivePromotedTiles()).values());
  const likedKeys = await getLikedKeys(user?.id);

  return (
    <main>
      <TopCategoryNav />
      <WhereToGo />
      <Mosaic
        items={personalizedShows}
        promoted={promoted}
        preferredCategories={prefs?.preferredCategories}
        likedKeys={likedKeys}
        signedIn={!!user}
      />
      {/* The weekend tiles must not repeat what the mosaic just showed — which
          means asking the mosaic in the order it actually renders, preferences
          included, or the exclusion would miss the tiles they reordered. */}
      <WeekendFeature excludeIds={mosaicShowIds(personalizedShows, prefs?.preferredCategories)} />
    </main>
  );
}
