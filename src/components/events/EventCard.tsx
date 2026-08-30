import Link from 'next/link';
import type { TicketType } from '@prisma/client';
import type { Event } from '@/types';
import { Card, Badge, CoverPlaceholder } from '@/components/ui';
// Same story as EventPublicView: the column holds taxonomy slugs, so it is
// read with the taxonomy's dictionary rather than the Eventbrite one.
import { eventCategoryEmoji, toEventCategory } from '@/lib/event-categories';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { formatDate, formatTime } from '@/lib/format';
import { formatPriceLabel } from '@/lib/money';
import { getLocale } from '@/i18n/getLocale';
import { getDictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';

interface EventCardProps {
  event: Event & { ticketTypes: TicketType[] };
}

export function EventCard({ event }: EventCardProps) {
  const { id, title, category, venue, city, startsAt, coverImage, ticketTypes } = event;
  // Read on the card itself rather than threaded through every list that draws
  // one: the card is a Server Component, so the cookie is right here.
  const locale = getLocale();
  const t = getDictionary(locale).events;

  const cheapestTicket =
    ticketTypes.length > 0
      ? [...ticketTypes].sort((a, b) => a.priceCents - b.priceCents)[0]
      : null;

  return (
    <Link href={`/events/${id}`} className="block min-w-0 group focus:outline-none focus-visible:ring-2 focus-visible:ring-coral rounded-xl">
      <Card className="h-full min-w-0 flex flex-col transition-transform duration-200 group-hover:-translate-y-1">
        {/* Cover image */}
        <div className="aspect-[16/9] w-full overflow-hidden relative">
          <CoverPlaceholder seed={id} glyph={eventCategoryEmoji(category)} />
          {coverImage && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverImage}
              alt={title}
              className="absolute inset-0 z-10 h-full w-full object-cover"
            />
          )}
        </div>

        {/* Body */}
        <div className="min-w-0 p-4 flex flex-col flex-1 gap-1">
          <Badge tone="coral">
            {eventCategoryLabel(locale, toEventCategory(category) ?? 'otros')}
          </Badge>

          <p className="text-coral text-sm font-semibold mt-1">
            {formatDate(startsAt, locale)} · {formatTime(startsAt, locale)}
          </p>

          <h3 className="font-semibold text-ink line-clamp-2 mt-1 leading-snug">
            {title}
          </h3>

          <p className="text-muted text-sm">
            {venue} · {city}
          </p>

          {/* Footer price */}
          <div className="mt-auto pt-3">
            {!cheapestTicket || cheapestTicket.priceCents <= 0 ? (
              <span className="text-sm font-medium text-success">{t.free}</span>
            ) : (
              <span className="text-sm font-medium text-ink">
                {fill(t.from, {
                  price: formatPriceLabel(cheapestTicket.priceCents, cheapestTicket.currency),
                })}
              </span>
            )}
          </div>
        </div>
      </Card>
    </Link>
  );
}
