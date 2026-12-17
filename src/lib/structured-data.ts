import { minorUnitsToAmount, sourcePriceIsFree } from '@/lib/money';
import { absoluteUrl } from '@/lib/seo';

// schema.org descriptions of the two kinds of event page, kept apart from the
// pages so what a search engine is told can be tested without rendering one.
//
// The rule the listings follow holds here too: say what is known and nothing
// else. A listing with no start time gets no Event at all, since `startDate`
// is the one field the type cannot do without and an invented one would put a
// wrong hour in a search result. A listing with no parsed price gets no offer.

type JsonLd = Record<string, unknown>;

const SCHEMA = 'https://schema.org';

/**
 * JSON for a `<script type="application/ld+json">` body. Titles and
 * descriptions come from scraped sources and organizers, so `<` is escaped:
 * a `</script>` inside one would otherwise close the element and let the rest
 * run as markup.
 */
export function serializeJsonLd(data: JsonLd): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function clean(text: string | null | undefined): string | undefined {
  const value = text?.replace(/\s+/g, ' ').trim();
  return value || undefined;
}

function place(name: string | undefined, city: string | undefined, street?: string): JsonLd {
  return {
    '@type': 'Place',
    ...(name ? { name } : {}),
    address: {
      '@type': 'PostalAddress',
      ...(street ? { streetAddress: street } : {}),
      addressLocality: city ?? 'Santiago',
      addressCountry: 'CL',
    },
  };
}

export type ShowJsonLdInput = {
  id: string;
  title: string;
  description: string | null;
  startsAt: Date | null;
  endsAt?: Date | null;
  venue: string | null;
  city?: string | null;
  priceText: string | null;
  priceCents: number | null;
  isFree?: boolean;
  currency: string;
  sourceUrl: string | null;
  imageUrl: string | null;
  organizer?: { name: string } | null;
  theater: { name: string };
};

/** An aggregated listing (`/shows/<id>`), or null when it has no start time. */
export function showJsonLd(show: ShowJsonLdInput): JsonLd | null {
  if (!show.startsAt) return null;

  const url = absoluteUrl(`/shows/${show.id}`);
  const currency = show.currency.toUpperCase();
  const free = show.isFree || (show.priceCents == null && sourcePriceIsFree(show.priceText));
  const price =
    show.priceCents != null
      ? Math.max(0, minorUnitsToAmount(show.priceCents, currency))
      : free
        ? 0
        : null;
  const description = clean(show.description);
  const organizer = clean(show.organizer?.name);

  return {
    '@context': SCHEMA,
    '@type': 'Event',
    name: show.title,
    url,
    startDate: show.startsAt.toISOString(),
    ...(show.endsAt && show.endsAt.getTime() > show.startsAt.getTime()
      ? { endDate: show.endsAt.toISOString() }
      : {}),
    eventStatus: `${SCHEMA}/EventScheduled`,
    eventAttendanceMode: `${SCHEMA}/OfflineEventAttendanceMode`,
    location: place(clean(show.venue) ?? clean(show.theater.name), clean(show.city)),
    ...(description ? { description } : {}),
    ...(show.imageUrl ? { image: [show.imageUrl] } : {}),
    ...(organizer ? { organizer: { '@type': 'Organization', name: organizer } } : {}),
    ...(price != null
      ? {
          offers: {
            '@type': 'Offer',
            price,
            priceCurrency: currency,
            // Tickets are sold by the source, so that is where the offer leads.
            url: show.sourceUrl ?? url,
          },
        }
      : {}),
  };
}

export type NativeEventJsonLdInput = {
  id: string;
  title: string;
  description: string;
  shortDescription?: string | null;
  startsAt: Date;
  endsAt: Date;
  venue: string;
  city: string;
  address: string;
  coverImage: string;
  isFree: boolean;
  organizer?: { name: string | null } | null;
  organization?: { name: string } | null;
  ticketTypes: {
    name: string;
    priceCents: number;
    currency: string;
    quantity: number;
    sold: number;
    status: string;
  }[];
};

/** An event published and sold on DondeGO itself (`/events/<id>`). */
export function nativeEventJsonLd(event: NativeEventJsonLdInput): JsonLd {
  const url = absoluteUrl(`/events/${event.id}`);
  const description = clean(event.shortDescription) ?? clean(event.description);
  const organizer = clean(event.organization?.name) ?? clean(event.organizer?.name);
  const onSale = event.ticketTypes.filter((type) => type.status === 'ACTIVE');

  const offers = onSale.map((type) => {
    const currency = type.currency.toUpperCase();
    return {
      '@type': 'Offer',
      name: type.name,
      price: event.isFree ? 0 : Math.max(0, minorUnitsToAmount(type.priceCents, currency)),
      priceCurrency: currency,
      availability: `${SCHEMA}/${type.sold >= type.quantity ? 'SoldOut' : 'InStock'}`,
      url,
    };
  });

  return {
    '@context': SCHEMA,
    '@type': 'Event',
    name: event.title,
    url,
    startDate: event.startsAt.toISOString(),
    ...(event.endsAt.getTime() > event.startsAt.getTime()
      ? { endDate: event.endsAt.toISOString() }
      : {}),
    eventStatus: `${SCHEMA}/EventScheduled`,
    eventAttendanceMode: `${SCHEMA}/OfflineEventAttendanceMode`,
    location: place(clean(event.venue), clean(event.city), clean(event.address)),
    ...(description ? { description } : {}),
    ...(event.coverImage ? { image: [event.coverImage] } : {}),
    ...(organizer ? { organizer: { '@type': 'Organization', name: organizer } } : {}),
    ...(offers.length > 0 ? { offers } : {}),
  };
}
