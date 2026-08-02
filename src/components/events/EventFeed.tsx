import Link from 'next/link';
import type { TicketType } from '@prisma/client';
import { CoverPlaceholder, TitlePoster } from '@/components/ui';
import type { Locale } from '@/i18n/config';
import { categoryEmoji, categoryLabel } from '@/lib/categories';
import { eventLocationLine } from '@/lib/event-display';
import { formatTime } from '@/lib/format';
import { formatTicketPrice } from '@/lib/money';
import type { Event } from '@/types';

const DISPLAY_TZ = 'America/Santiago';
const LOCALE_TAGS: Record<string, string> = { es: 'es-CL', en: 'en-US' };

type FeedEvent = Event & { ticketTypes: TicketType[] };

interface EventFeedProps {
  events: FeedEvent[];
  locale: Locale;
  emptyTitle: string;
  emptyText: string;
  freeLabel: string;
  fromLabel: string;
}

function localeTag(locale: string): string {
  return LOCALE_TAGS[locale] ?? LOCALE_TAGS.en;
}

/** Stable day key in the display timezone, so grouping matches what is shown. */
function dayKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: DISPLAY_TZ,
  }).format(date);
}

function dayHeading(date: Date, locale: string): string {
  const tag = localeTag(locale);
  const heading = new Intl.DateTimeFormat(tag, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: DISPLAY_TZ,
  })
    .format(date)
    .replace(/\./g, '');

  return heading.charAt(0).toLocaleUpperCase(tag) + heading.slice(1);
}

/**
 * Cheapest tier a reader could actually be sold, or be told is sold out.
 * Drafts, paused and archived tiers are not on offer, so quoting "from" their
 * price would advertise a number nobody can pay — the same rule the mosaic
 * applies to organizer events.
 */
function cheapestTicket(ticketTypes: TicketType[]): TicketType | null {
  const onOffer = ticketTypes.filter(
    (ticket) => ticket.status === 'ACTIVE' || ticket.status === 'SOLD_OUT'
  );
  if (onOffer.length === 0) return null;
  return [...onOffer].sort((a, b) => a.priceCents - b.priceCents)[0];
}

/** Consecutive runs of events sharing a calendar day, in feed order. */
function groupByDay(events: FeedEvent[]): { key: string; date: Date; events: FeedEvent[] }[] {
  const days: { key: string; date: Date; events: FeedEvent[] }[] = [];

  for (const event of events) {
    const key = dayKey(event.startsAt);
    const last = days[days.length - 1];
    if (last && last.key === key) last.events.push(event);
    else days.push({ key, date: event.startsAt, events: [event] });
  }

  return days;
}

/**
 * Chronological event feed in the afisha idiom: events run down the page as
 * hairline-separated rows under a heading per day, rather than as a grid of
 * cards. Each row is time · thumbnail · title · venue · price.
 */
export function EventFeed({
  events,
  locale,
  emptyTitle,
  emptyText,
  freeLabel,
  fromLabel,
}: EventFeedProps) {
  if (events.length === 0) {
    return (
      <div className="border-t border-ink/10 py-16 text-center">
        <p className="font-serif text-xl font-bold text-ink">{emptyTitle}</p>
        <p className="mt-2 text-sm text-muted">{emptyText}</p>
      </div>
    );
  }

  return (
    <div>
      {groupByDay(events).map((day) => (
        <section key={day.key} className="mb-8 last:mb-0">
          <h3 className="border-b-2 border-ink/80 pb-2 font-serif text-lg font-bold text-ink sm:text-xl">
            {dayHeading(day.date, locale)}
          </h3>

          <ul className="m-0 list-none p-0">
            {day.events.map((event) => {
              const ticket = cheapestTicket(event.ticketTypes);
              // "Free" is the organizer's own claim about the event, or a tier
              // priced at zero — not the absence of tiers. An event with none
              // configured yet has no price to show, and saying "Free" for it
              // would promise something nobody has offered.
              const free = event.isFree || (ticket != null && ticket.priceCents <= 0);
              const priceLabel =
                !free && ticket
                  ? `${fromLabel} ${formatTicketPrice(ticket.priceCents, ticket.currency)}`
                  : null;

              return (
                <li key={event.id} className="border-b border-ink/10">
                  <Link
                    href={`/events/${event.id}`}
                    className="group flex items-start gap-3 py-4 text-ink no-underline transition-colors hover:bg-ink/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-coral sm:gap-5 sm:py-5"
                  >
                    {/* Own column from sm up; folded into the eyebrow on
                        phones, where a 12-hour label would wrap. */}
                    <span className="hidden w-24 shrink-0 whitespace-nowrap pt-0.5 font-serif text-lg font-bold leading-none text-ink sm:block">
                      {formatTime(event.startsAt, locale)}
                    </span>

                    <span className="relative aspect-[4/3] w-24 shrink-0 overflow-hidden bg-neutral-900 sm:w-32">
                      {event.coverImage ? (
                        <CoverPlaceholder seed={event.id} glyph={categoryEmoji(event.category)} />
                      ) : (
                        <TitlePoster title={event.title} />
                      )}
                      {event.coverImage && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={event.coverImage}
                          alt=""
                          loading="lazy"
                          className="absolute inset-0 z-10 h-full w-full object-cover"
                        />
                      )}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-coral">
                        <span className="sm:hidden">
                          {formatTime(event.startsAt, locale)} ·{' '}
                        </span>
                        {categoryLabel(event.category)}
                      </span>
                      <span className="mt-1 block font-serif text-base font-bold leading-snug text-ink group-hover:underline sm:text-xl">
                        {event.title}
                      </span>
                      <span className="mt-1 block truncate text-sm text-muted">
                        {eventLocationLine(event)}
                      </span>
                      <span className="mt-1 block text-sm font-semibold text-ink sm:hidden">
                        {free ? <span className="text-success">{freeLabel}</span> : priceLabel}
                      </span>
                    </span>

                    <span className="hidden shrink-0 whitespace-nowrap pt-0.5 text-right text-sm font-semibold text-ink sm:block">
                      {free ? <span className="text-success">{freeLabel}</span> : priceLabel}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
