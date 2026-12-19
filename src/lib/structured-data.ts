import { minorUnitsToAmount, sourcePriceIsFree } from '@/lib/money';
import { absoluteUrl } from '@/lib/seo';
import { showDetailHref } from '@/lib/show-slug';
import { santiagoDateKey } from '@/lib/weekend';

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
  /** Who is on stage, when the listing is billed by its act: `performerOf`. */
  performer?: { name: string; type: 'MusicGroup' | 'Person' } | null;
  theater: { name: string };
};

/**
 * A listing page as an ordered list of the pages it links to. Names and
 * addresses only: each item's own page carries its full Event description, and
 * repeating dates and prices here would be a second copy to keep in step.
 */
export function itemListJsonLd(name: string, items: readonly { name: string; url: string }[]): JsonLd {
  return {
    '@context': SCHEMA,
    '@type': 'ItemList',
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      url: item.url,
    })),
  };
}

/**
 * The site itself, with the address its search answers at. Printed once, on
 * the homepage: it is what lets a search engine offer a search box for the
 * site under its result, pointed at our own results page.
 */
export function webSiteJsonLd(description?: string): JsonLd {
  return {
    '@context': SCHEMA,
    '@type': 'WebSite',
    name: 'DondeGO',
    url: absoluteUrl('/'),
    inLanguage: 'es-CL',
    ...(description ? { description } : {}),
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${absoluteUrl('/events')}?query={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export type Breadcrumb = { name: string; path: string };

/**
 * Where a page sits in the site, outermost first and the page itself last.
 * This is what replaces the bare address under a search result with
 * "DondeGO › Conciertos".
 */
export function breadcrumbJsonLd(trail: readonly Breadcrumb[]): JsonLd {
  return {
    '@context': SCHEMA,
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: absoluteUrl(crumb.path),
    })),
  };
}

/** The questions printed under a listing, word for word as they appear there. */
export function faqJsonLd(
  questions: readonly { question: string; answer: string }[]
): JsonLd {
  return {
    '@context': SCHEMA,
    '@type': 'FAQPage',
    mainEntity: questions.map(({ question, answer }) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  };
}

/**
 * When a listing ends, as far as that is actually known.
 *
 * An end on the same day as the start is the source's own closing time and is
 * passed on whole. An end on a later day is a different thing: the scrapers
 * record a run's last day stamped with the hour its functions *begin*
 * (src/lib/scrapers/index.ts, src/lib/scrapers/puntoticket.ts), so the date is
 * real and the time of day is not an ending at all. Published as an instant it
 * told search engines a two-day fair closes at noon on its second day. The date
 * alone is what is known, and schema.org accepts a date here.
 */
function endDate(startsAt: Date, endsAt: Date): string {
  const lastDay = santiagoDateKey(endsAt);
  return lastDay === santiagoDateKey(startsAt) ? endsAt.toISOString() : lastDay;
}

/** An aggregated listing (`/shows/<title>-<id>`), or null when it has no start time. */
export function showJsonLd(show: ShowJsonLdInput): JsonLd | null {
  if (!show.startsAt) return null;

  const url = absoluteUrl(showDetailHref(show));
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
      ? { endDate: endDate(show.startsAt, show.endsAt) }
      : {}),
    eventStatus: `${SCHEMA}/EventScheduled`,
    eventAttendanceMode: `${SCHEMA}/OfflineEventAttendanceMode`,
    location: place(clean(show.venue) ?? clean(show.theater.name), clean(show.city)),
    ...(description ? { description } : {}),
    ...(show.imageUrl ? { image: [show.imageUrl] } : {}),
    ...(organizer ? { organizer: { '@type': 'Organization', name: organizer } } : {}),
    ...(show.performer
      ? { performer: { '@type': show.performer.type, name: show.performer.name } }
      : {}),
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
