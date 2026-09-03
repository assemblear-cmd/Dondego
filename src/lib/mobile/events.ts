import type { ListedShow } from '@/lib/data/shows';
import { formatPriceLabel, sourcePriceIsFree } from '@/lib/money';
import { EVENT_CATEGORIES, inEventCategory, isEventCategory } from '@/lib/taxonomy';
import { santiagoDateKey, weekendWindow } from '@/lib/weekend';

// Shared mapping layer for the /api/v1 mobile endpoints. The web pages keep
// consuming ListedShow directly; mobile gets a stable wire shape with a
// `kind` discriminator ("native" organizer Event vs "scraped" Show) and
// prefixed ids ("event_<id>" / "show_<id>").

export type MobileEventSummary = {
  id: string;
  kind: 'native' | 'scraped';
  title: string;
  startsAt: string | null;
  venueName: string | null;
  imageUrl: string | null;
  categories: string[];
  // Scraped only: canonical external CTA. Native events have no sourceUrl —
  // the app opens the in-app detail screen instead of a browser.
  sourceUrl: string | null;
  priceText: string | null;
  isFree: boolean;
  priceMinor: number | null;
  minPriceMinor: number | null;
  currency: string;
  // Owner-only extras, set by /api/v1/me/events — the one list that carries
  // the caller's own events in every moderation status. Public listings only
  // ever contain published events, so they leave these undefined rather than
  // handing anonymous callers a moderation state to read.
  status?: string;
  isPublished?: boolean;
};

export type Paged<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
};

/**
 * The one rule that decides whether a native event has a public page: both the
 * moderation status and the legacy flag must say published. /api/v1/me/events
 * ships `status`/`isPublished` so the app can apply this same rule and send an
 * unpublished own event to the organizer screen instead of a 404.
 */
export function isPubliclyVisible(event: { status: string; isPublished: boolean }): boolean {
  return event.status === 'PUBLISHED' && event.isPublished;
}

/** Native organizer events enter ListedShow with an internal /events/ link. */
export function isNativeListedShow(show: Pick<ListedShow, 'sourceUrl'>): boolean {
  return show.sourceUrl?.startsWith('/events/') ?? false;
}

/** Strips the wire prefix; returns null when the id doesn't match the kind. */
export function unprefixedId(wireId: string, kind: 'native' | 'scraped'): string | null {
  const prefix = kind === 'native' ? 'event_' : 'show_';
  if (!wireId.startsWith(prefix)) return null;
  const raw = wireId.slice(prefix.length);
  return raw.length > 0 ? raw : null;
}

export function mobileEventSummary(show: ListedShow): MobileEventSummary {
  const native = isNativeListedShow(show);
  const priceText = formatPriceLabel(show.priceCents, show.currency, {
    fallbackText: show.priceText,
  });

  return {
    id: `${native ? 'event' : 'show'}_${show.id}`,
    kind: native ? 'native' : 'scraped',
    title: show.title,
    startsAt: show.startsAt?.toISOString() ?? null,
    venueName: show.venue ?? show.theater.name,
    imageUrl: show.imageUrl,
    categories: show.categories,
    sourceUrl: native ? null : show.sourceUrl,
    priceText: priceText || null,
    isFree:
      show.isFree === true ||
      (show.priceCents != null && show.priceCents <= 0) ||
      sourcePriceIsFree(show.priceText),
    priceMinor: native ? null : show.priceCents,
    minPriceMinor: native ? show.priceCents : null,
    currency: show.currency,
  };
}

/**
 * Count-driven category strip (invariant: only non-empty categories, ordered
 * by count desc, taxonomy order as tie-breaker). Counted from the same list
 * the feed serves so chips and results never disagree.
 */
export function mobileCategoryCounts(shows: Pick<ListedShow, 'categories'>[]) {
  const counts = new Map<string, number>();
  for (const show of shows) {
    for (const category of show.categories) {
      counts.set(category, (counts.get(category) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .sort(([aSlug, aCount], [bSlug, bCount]) => {
      if (aCount !== bCount) return bCount - aCount;
      return (
        EVENT_CATEGORIES.indexOf(aSlug as (typeof EVENT_CATEGORIES)[number]) -
        EVENT_CATEGORIES.indexOf(bSlug as (typeof EVENT_CATEGORIES)[number])
      );
    })
    .map(([slug, count]) => ({ slug, count }));
}

export type MobileEventFilters = {
  category?: string | null;
  query?: string | null;
  /** YYYY-MM-DD in America/Santiago. */
  date?: string | null;
  weekend?: boolean;
  kind?: 'native' | 'scraped' | null;
};

export function filterListedShows(shows: ListedShow[], filters: MobileEventFilters): ListedShow[] {
  const query = filters.query?.trim().toLowerCase() ?? '';
  const weekend = filters.weekend ? weekendWindow() : null;

  return shows.filter((show) => {
    // The site's one category rule, so the app's "Otros" holds what the web's
    // does — a listing that declares no known category. The route rejects a
    // category the taxonomy does not have before it ever reaches here.
    const category = filters.category;
    if (category && (!isEventCategory(category) || !inEventCategory(show.categories, category))) {
      return false;
    }
    if (filters.kind) {
      const native = isNativeListedShow(show);
      if (filters.kind === 'native' && !native) return false;
      if (filters.kind === 'scraped' && native) return false;
    }
    if (filters.date || weekend) {
      if (!show.startsAt) return false;
      const key = santiagoDateKey(show.startsAt);
      if (filters.date && key !== filters.date) return false;
      if (weekend && (key < weekend.start || key > weekend.end)) return false;
    }
    if (query) {
      const haystack = [show.title, show.venue, show.theater.name, ...show.categories]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;

export type Pagination = { page: number; pageSize: number };

/** Clamped `?page=&pageSize=` parsing shared by every v1 list endpoint. */
export function parsePagination(params: URLSearchParams): Pagination {
  const rawPage = Number.parseInt(params.get('page') ?? '', 10);
  const rawSize = Number.parseInt(params.get('pageSize') ?? '', 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
  const pageSize =
    Number.isFinite(rawSize) && rawSize >= 1 ? Math.min(rawSize, MAX_PAGE_SIZE) : DEFAULT_PAGE_SIZE;
  return { page, pageSize };
}

export function paginate<T>(items: T[], { page, pageSize }: Pagination): Paged<T> {
  const start = (page - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page,
    pageSize,
    total: items.length,
    hasMore: start + pageSize < items.length,
  };
}
