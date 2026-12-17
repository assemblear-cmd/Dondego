import type { ListedShow } from '@/lib/data/shows';
import { isNativeListedShow } from '@/lib/mobile/events';
import { showDetailHref } from '@/lib/show-slug';

// Where a listing goes when a reader clicks it.
//
// Always a page on DondeGO, never the source. A scraped listing has its own
// page here — poster, description, price, and the link out to the source — so
// a reader who clicks a tile lands somewhere that tells them what the evening
// is before deciding to leave for the ticketing site. Native events keep
// their existing /events/<id> page.

// The scraped show's address carries its title; how it is built and read back
// lives in src/lib/show-slug.ts.
export { showDetailHref };

/** The DondeGO page for a native organizer event. */
export function eventDetailHref(id: string): string {
  return `/events/${id}`;
}

/** The DondeGO page for a listing of either kind. */
export function listedShowHref(
  show: Pick<ListedShow, 'id' | 'sourceUrl'> & { title?: string | null }
): string {
  return isNativeListedShow(show) ? eventDetailHref(show.id) : showDetailHref(show);
}

/**
 * The source site as a reader would name it — "ticketplus.cl", "municipal.cl"
 * — for the button that leaves DondeGO. Null when the link is unusable, so the
 * caller leaves the button off rather than printing an empty host.
 */
export function sourceSiteName(sourceUrl: string | null | undefined): string | null {
  const url = sourceUrl?.trim();
  if (!url || url.startsWith('/')) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}
