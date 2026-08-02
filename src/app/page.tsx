import { TopCategoryNav } from '@/components/home/TopCategoryNav';
import { WhereToGo } from '@/components/home/WhereToGo';
import { Mosaic, mosaicShowIds } from '@/components/home/Mosaic';
import { WeekendFeature } from '@/components/home/WeekendFeature';
import { getUpcomingShows } from '@/lib/data/shows';
import { getActivePromotedTiles } from '@/lib/promotion/homepage';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const shows = await getUpcomingShows();
  // Paid homepage tile placements (approved/live, window covering now).
  // Positions without one keep the normal mosaic content.
  const promoted = Array.from((await getActivePromotedTiles()).values());

  return (
    <main>
      <TopCategoryNav />
      <WhereToGo />
      <Mosaic items={shows} promoted={promoted} />
      {/* The weekend tiles must not repeat what the mosaic just showed. */}
      <WeekendFeature excludeIds={mosaicShowIds(shows)} />
    </main>
  );
}
