import { prisma } from '@/lib/prisma';
import { hasDirectLink, isShowOver } from '@/lib/data/showQuery';
import { eventDetailHref, showDetailHref } from '@/lib/event-href';
import { isPubliclyVisible } from '@/lib/mobile/events';
import { renderableCoverImage } from '@/lib/cover-image';

// What the Instagram account has posted, and where each event is to be had: the
// list behind /ig, and the event behind each short address a caption carries.
//
// These lead straight to the seller, unlike every other listing on the site
// (src/lib/event-href.ts). The reader has already seen the poster and what the
// evening is, on Instagram; a page here would only say it again.
//
// Neither read is cached. The visitor who matters most is the one who saw a
// post a minute ago, and a cached list is served stale to exactly that person,
// without the event they came for. The tables are small and the visits few.

/** How far back /ig goes. A post older than this has scrolled out of reach. */
const LIST_DAYS = 30;
const LIST_LIMIT = 60;

export type PostedEvent = {
  id: string;
  /** The event's own page at the seller, or here when that is where it sells. */
  href: string;
  /** As the post spelled it, which is what the reader is looking for. */
  title: string;
  imageUrl: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  over: boolean;
};

/** An event as the poster logs name it: the table it came from, and its id. */
type PostRef = { source: string; sourceId: string };

const keyOf = ({ source, sourceId }: PostRef) => `${source}:${sourceId}`;

/** The seller's page for a listing, or its page here when there is no such link. */
function listingHref(show: { id: string; title: string; sourceUrl: string | null }): string {
  const url = show.sourceUrl?.trim() ?? '';
  // Written out by URL, because it goes into a header, which takes only ASCII.
  return hasDirectLink(show) && /^https?:/i.test(url) ? new URL(url).href : showDetailHref(show);
}

/**
 * Those events, by `keyOf`. One is missing when it leads nowhere: its row is
 * gone, or it was withdrawn before it took place.
 */
async function loadPages(refs: PostRef[], now: Date): Promise<Map<string, PostedEvent>> {
  const idsFrom = (source: string) =>
    refs.filter((ref) => ref.source === source).map((ref) => ref.sourceId);
  const [shows, events] = await Promise.all([
    prisma.show.findMany({
      where: { id: { in: idsFrom('show') } },
      select: {
        id: true,
        title: true,
        imageUrl: true,
        sourceUrl: true,
        startsAt: true,
        endsAt: true,
        isActive: true,
      },
    }),
    prisma.event.findMany({
      where: { id: { in: idsFrom('event') } },
      select: {
        id: true,
        title: true,
        coverImage: true,
        startsAt: true,
        endsAt: true,
        status: true,
        isPublished: true,
      },
    }),
  ]);

  const pages = new Map<string, PostedEvent>();
  for (const { isActive, sourceUrl, ...show } of shows) {
    const over = isShowOver(show, now);
    if (!isActive && !over) continue;
    pages.set(`show:${show.id}`, {
      ...show,
      href: listingHref({ ...show, sourceUrl }),
      imageUrl: renderableCoverImage(show.imageUrl),
      over,
    });
  }
  for (const event of events) {
    if (!isPubliclyVisible(event)) continue;
    pages.set(`event:${event.id}`, {
      id: event.id,
      href: eventDetailHref(event.id),
      title: event.title,
      imageUrl: renderableCoverImage(event.coverImage),
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      over: isShowOver(event, now),
    });
  }
  return pages;
}

/** The account's posts, newest first, each event once. */
export async function getInstagramPosts(now: Date = new Date()): Promise<PostedEvent[]> {
  const posts = await prisma.instagramPost.findMany({
    where: { postedAt: { gte: new Date(now.getTime() - LIST_DAYS * 86_400_000) } },
    orderBy: { postedAt: 'desc' },
    take: LIST_LIMIT,
    select: { source: true, sourceId: true, title: true },
  });
  const pages = await loadPages(posts, now);

  const listed: PostedEvent[] = [];
  for (const post of posts) {
    const page = pages.get(keyOf(post));
    if (!page) continue;
    listed.push({ ...page, title: post.title });
    // A story sent on its own has a row beside the feed post's.
    pages.delete(keyOf(post));
  }
  return listed;
}

/**
 * Where a short address leads, or null when it leads nowhere.
 *
 * Looked up among the channel's posts and not the account's: every event goes
 * out on the channel first, so the address already works in the moments between
 * the caption going public and its own row being written.
 */
export async function findPostedHref(code: string, now: Date = new Date()): Promise<string | null> {
  const post = await prisma.telegramPost.findFirst({
    where: { sourceId: { endsWith: code } },
    orderBy: { postedAt: 'desc' },
    select: { source: true, sourceId: true },
  });
  if (!post) return null;
  return (await loadPages([post], now)).get(keyOf(post))?.href ?? null;
}
