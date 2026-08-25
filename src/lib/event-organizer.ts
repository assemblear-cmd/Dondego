// Who is actually putting an event on — the line a tile credits.
//
// A listing's source is not always its organizer. A large part of the
// aggregator's calendar arrives through a ticketing platform or a listings
// site: Songkick, PuntoTicket, Passline. Crediting those would tell a reader
// where the row was scraped from, which is our plumbing, not their answer to
// "who is doing this?". For those sources the organizer is the venue the
// listing names — Movistar Arena, Blondie, Palermo Café — the organisation that
// actually runs the night.
//
// Everywhere else the source *is* the organizer: an event scraped off Teatro
// Municipal's own site is put on by Teatro Municipal, and its `venue` field is
// only the hall inside it ("Sala Principal"), which must never be credited.

/**
 * Location kinds that resell or index other people's events. A venue tagged
 * with one of these is a conduit, not an organizer.
 */
const PLATFORM_KINDS = ['ticketera', 'plataforma-cultural'] as const;

/**
 * A producer is the organizer even when it also runs a listings page —
 * Fundación Teatro a Mil programmes the festival it lists. `productora`
 * therefore outranks the platform kinds above.
 */
const PRODUCER_KIND = 'productora';

export type OrganizerSource = {
  /** The venue the listing was scraped from. */
  theater: { name: string; categories?: string[] };
  /** The venue named inside the listing, when the source publishes one. */
  venue?: string | null;
};

/** True when the source only resells or indexes events it does not run. */
export function isTicketPlatform(categories: readonly string[] = []): boolean {
  if (categories.includes(PRODUCER_KIND)) return false;
  return PLATFORM_KINDS.some((kind) => categories.includes(kind));
}

/**
 * Listings print the room as well as the house ("Centro Gabriela Mistral - GAM
 * - Sala N1 (Edificio B, piso 2)"). A credit wants the house.
 */
export function organizationName(raw: string): string {
  const house = raw.split(/\s+[-–—]\s+(?=Sala|Salón|Espacio|Edificio|Piso)/i)[0];
  return house.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, ' ').trim();
}

/**
 * The organisation to credit for a scraped listing: the venue named in the
 * listing when it came off a ticketing platform, the source venue otherwise.
 * Null when neither is usable, so callers leave the credit off rather than
 * print an empty line.
 */
export function eventOrganizer({ theater, venue }: OrganizerSource): string | null {
  const fromListing = venue?.trim() ? organizationName(venue) : '';
  const fromSource = theater.name?.trim() ? organizationName(theater.name) : '';

  if (isTicketPlatform(theater.categories)) return fromListing || fromSource || null;
  return fromSource || fromListing || null;
}

/**
 * The credit a listing prints, in the order a reader reads it: the
 * organisation running the event, then the room the listing names when that
 * adds something the credit does not already say.
 *
 * Every surface that lists events uses this — tiles, day index, search
 * results — so a reader is told the same thing about the same event wherever
 * they meet it, and no page falls back to naming the ticketing platform we
 * scraped the row from. The dedupe is what a platform listing needs: its
 * credit *is* the venue it names, so printing both would say it twice.
 */
export function creditParts(show: {
  organizer?: { name: string } | null;
  venue?: string | null;
}): string[] {
  return [show.organizer?.name, show.venue]
    .map((part) => part?.trim())
    .filter((part, index, parts): part is string => !!part && parts.indexOf(part) === index);
}
