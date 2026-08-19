// Display helpers for events that were published before every field was
// filled in. A name-only event has no venue and no address, and the pages must
// read as "not announced yet" rather than as stray separators.

export const LOCATION_TBA = 'Location to be announced';

type LocationParts = {
  venue?: string | null;
  address?: string | null;
  city?: string | null;
};

export type LocationField = 'venue' | 'address' | 'city';

const DEFAULT_LOCATION_ORDER: LocationField[] = ['venue', 'address', 'city'];

// Case and punctuation are noise when deciding whether two columns name the
// same place. The padding makes containment word-aware, so the venue "Sala
// Serena" does not swallow the city "La Serena".
function locationKey(value: string): string {
  return ` ${value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
}

/**
 * The filled-in parts of a location, in the requested order, with every
 * repetition dropped. Repetition is the normal case rather than the exception:
 * an organizer who types only "Santiago" as the address gets it copied into
 * `venue` on top of the "Santiago" city default, so all three columns say the
 * same word. A part is dropped when a kept part already says it, and a longer
 * part that spells out a shorter one — an address ending in the city — takes
 * that shorter part's place instead of repeating it.
 */
export function eventLocationParts(
  parts: LocationParts,
  order: LocationField[] = DEFAULT_LOCATION_ORDER
): string[] {
  const kept: { value: string; key: string }[] = [];

  for (const field of order) {
    const value = parts[field]?.trim();
    if (!value) continue;
    const key = locationKey(value);
    if (key.trim() === '') continue;
    if (kept.some((entry) => entry.key.includes(key))) continue;

    const absorbed = kept.findIndex((entry) => key.includes(entry.key));
    if (absorbed === -1) {
      kept.push({ value, key });
      continue;
    }
    kept.splice(absorbed, 1, { value, key });
    for (let i = kept.length - 1; i > absorbed; i--) {
      if (key.includes(kept[i].key)) kept.splice(i, 1);
    }
  }

  return kept.map((entry) => entry.value);
}

/** "Venue, Street 123, Santiago" from whichever parts exist. */
export function eventLocationLine(parts: LocationParts, fallback: string = LOCATION_TBA): string {
  return eventLocationParts(parts).join(', ') || fallback;
}

/**
 * A Maps *search* link, not a pin: the address is free text an organizer typed,
 * so there are no coordinates to point at, and a search still lands somewhere
 * useful when the address is only a city name. Null when there is nothing to
 * search for.
 */
export function eventMapsUrl(
  parts: LocationParts,
  order: LocationField[] = DEFAULT_LOCATION_ORDER
): string | null {
  const query = eventLocationParts(parts, order).join(', ');
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** Short form for dense rows: the venue if known, otherwise the city. */
export function eventPlaceLabel(parts: LocationParts, fallback: string = LOCATION_TBA): string {
  return parts.venue?.trim() || parts.address?.trim() || parts.city?.trim() || fallback;
}
