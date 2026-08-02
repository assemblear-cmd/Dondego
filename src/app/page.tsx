import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { Container } from '@/components/ui';
import { EventFeed } from '@/components/events/EventFeed';
import { getLocale } from '@/i18n/getLocale';
import { getDictionary } from '@/i18n/config';
import { TopCategoryNav } from '@/components/home/TopCategoryNav';
import { WhereToGo } from '@/components/home/WhereToGo';
import { Mosaic } from '@/components/home/Mosaic';
import { WeekendFeature } from '@/components/home/WeekendFeature';
import { getUpcomingShows } from '@/lib/data/shows';
import { getActivePromotedTiles } from '@/lib/promotion/homepage';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const locale = getLocale();
  const t = getDictionary(locale).home;
  const events = await prisma.event.findMany({
    where: {
      isPublished: true,
      status: 'PUBLISHED',
      startsAt: { gte: new Date() },
      // Same rule the mosaic applies to organizer events (see
      // getPublishedOrganizerEvents): this is a Santiago listing, and an event
      // in another city has no business opening the homepage.
      city: { contains: 'Santiago' },
    },
    include: { ticketTypes: true },
    orderBy: { startsAt: 'asc' },
    // A feed reads longer than the card grid it replaced; the full list is
    // still one click away under "see all".
    take: 12,
  });
  const shows = await getUpcomingShows();
  // Paid homepage tile placements (approved/live, window covering now).
  // Positions without one keep the normal mosaic content.
  const promoted = Array.from((await getActivePromotedTiles()).values());

  return (
    <main>
      <TopCategoryNav />
      <WhereToGo />
      <Mosaic items={shows} promoted={promoted} />
      <WeekendFeature />

      {/* UPCOMING EVENTS — chronological feed, not a card grid */}
      <section className="bg-canvas py-10">
        {/* Narrower than the mosaic on purpose: a feed row is a line of text,
            and 1600px of eye travel between title and price is not readable. */}
        <Container>
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 className="font-serif text-xl font-bold text-ink sm:text-2xl">{t.upcomingEvents}</h2>
            <Link
              href="/events"
              className="shrink-0 text-sm font-semibold text-coral no-underline hover:underline"
            >
              {t.seeAll} →
            </Link>
          </div>
          <EventFeed
            events={events}
            locale={locale}
            emptyTitle={t.feedEmptyTitle}
            emptyText={t.feedEmptyText}
            freeLabel={t.feedFree}
            fromLabel={t.feedFrom}
          />
        </Container>
      </section>
    </main>
  );
}
