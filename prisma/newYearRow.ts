import { santiagoTime } from '../src/lib/scrapers/dates';
import type { NewYearEvent } from './newYearEvents';

/** `2026-12-31T22:30`, or a bare day, as the instant it is in Santiago. */
function instant(local: string): Date {
  const [day, time = '00:00'] = local.split('T');
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return santiagoTime(y, m - 1, d, hh, mm);
}

/** The columns of a listed event, as the catalogue stores them. */
export function newYearRow(event: NewYearEvent) {
  return {
    externalId: `ano-nuevo-2027:${event.slug}`,
    title: event.title,
    description: event.description,
    startsAt: instant(event.start),
    endsAt: event.end ? instant(event.end) : null,
    venue: event.venue,
    category: event.categories[0],
    categories: [...event.categories],
    priceCents: event.price ?? null,
    priceText: event.price == null ? null : `${event.price} CLP`,
    currency: 'CLP',
    sourceUrl: event.sourceUrl,
    imageUrl: event.imageUrl ?? null,
  };
}
