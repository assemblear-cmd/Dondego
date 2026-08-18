import Link from 'next/link';
import { Badge, Card, TitlePoster } from '@/components/ui';
import type { Locale } from '@/i18n/config';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { isEventCategory, type ListedShow } from '@/lib/data/shows';
import { EVENT_CATEGORY_EMOJI } from '@/lib/event-categories';
import { listedShowHref } from '@/lib/event-href';
import { formatDate, formatTime } from '@/lib/format';
import { formatPriceLabel } from '@/lib/money';

// Search results. Both kinds of listing — scraped and native — are cards of
// the same shape here, because to a reader searching they are the same thing:
// an evening out. Every card opens the event's page on DondeGO; the way out to
// the ticketing site lives on that page.

export type SearchResultsCopy = {
  emptyTitle: string;
  emptyText: string;
  free: string;
  tba: string;
};

export function SearchResults({
  shows,
  locale,
  copy,
}: {
  shows: ListedShow[];
  locale: Locale;
  copy: SearchResultsCopy;
}) {
  if (shows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <p className="text-xl font-semibold text-ink">{copy.emptyTitle}</p>
        <p className="mt-2 text-sm text-muted">{copy.emptyText}</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {shows.map((show) => {
        const category = show.categories.find(isEventCategory) ?? 'otros';
        const priceLabel = formatPriceLabel(show.priceCents, show.currency, {
          freeLabel: copy.free,
          fallbackText: show.priceText,
        });
        const place = [show.venue, show.theater.name]
          .map((part) => part?.trim())
          .filter((part, index, parts): part is string => !!part && parts.indexOf(part) === index)
          .join(' · ');

        return (
          <Link
            key={show.id}
            href={listedShowHref(show)}
            className="group block min-w-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-coral"
          >
            <Card className="flex h-full min-w-0 flex-col transition-transform duration-200 group-hover:-translate-y-1">
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-neutral-900">
                {show.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={show.imageUrl}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : (
                  <TitlePoster title={show.title} />
                )}
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-1 p-4">
                <Badge tone="coral">
                  {EVENT_CATEGORY_EMOJI[category]} {eventCategoryLabel(locale, category)}
                </Badge>

                <p className="mt-1 text-sm font-semibold text-coral">
                  {show.startsAt
                    ? `${formatDate(show.startsAt, locale)} · ${formatTime(show.startsAt, locale)}`
                    : copy.tba}
                </p>

                <h3 className="mt-1 line-clamp-2 font-semibold leading-snug text-ink">
                  {show.title}
                </h3>

                {place && <p className="line-clamp-1 text-sm text-muted">{place}</p>}

                {priceLabel && (
                  <div className="mt-auto pt-3">
                    <span className="text-sm font-medium text-ink">{priceLabel}</span>
                  </div>
                )}
              </div>
            </Card>
          </Link>
        );
      })}
    </div>
  );
}
