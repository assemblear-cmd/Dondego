import type { TicketType } from '@prisma/client';
import type { Event } from '@/types';
import { EventCard } from './EventCard';
import { getDictionary, type Locale } from '@/i18n/config';

interface EventGridProps {
  locale: Locale;
  events: (Event & { ticketTypes: TicketType[] })[];
}

export function EventGrid({ events, locale }: EventGridProps) {
  if (events.length === 0) {
    const t = getDictionary(locale).events;
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <p className="text-xl font-semibold text-ink">{t.emptyTitle}</p>
        <p className="text-muted text-sm mt-2">{t.emptyText}</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
      {events.map((event) => (
        <EventCard locale={locale} key={event.id} event={event} />
      ))}
    </div>
  );
}
