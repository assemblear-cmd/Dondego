// Display helpers for events that were published before every field was
// filled in. A name-only event has no venue and no address, and the pages must
// read as "not announced yet" rather than as stray separators.

export const LOCATION_TBA = 'Location to be announced';

type LocationParts = {
  venue?: string | null;
  address?: string | null;
  city?: string | null;
};

/** "Venue, Street 123, Santiago" from whichever parts exist. */
export function eventLocationLine(parts: LocationParts, fallback: string = LOCATION_TBA): string {
  const seen: string[] = [];
  for (const part of [parts.venue, parts.address, parts.city]) {
    const value = part?.trim();
    if (value && !seen.some((existing) => existing.toLowerCase() === value.toLowerCase())) {
      seen.push(value);
    }
  }
  return seen.length > 0 ? seen.join(', ') : fallback;
}

/** Short form for dense rows: the venue if known, otherwise the city. */
export function eventPlaceLabel(parts: LocationParts, fallback: string = LOCATION_TBA): string {
  return parts.venue?.trim() || parts.address?.trim() || parts.city?.trim() || fallback;
}
