// Turning a link an admin pasted into an event id.
//
// The admin promotions board asks for "the link to the event on the site",
// which in practice is whatever the browser's address bar held: an absolute
// URL, a path, or — when someone copies it out of the database — the bare id.
// All three name the same event, so all three are accepted; anything else is
// rejected rather than guessed at, so a mistyped link fails loudly instead of
// scheduling the wrong poster.

/** Event ids are cuids, but stay permissive: existence is checked in the DB. */
const ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/;

/** `/events/<id>` anywhere in a path, with or without a trailing slash. */
const PATH_PATTERN = /(?:^|\/)events\/([A-Za-z0-9_-]{6,64})\/?$/;

/**
 * Extract the event id from a pasted reference, or null when the input is not
 * an event link at all.
 */
export function parseEventRef(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Absolute URL — drop the origin, query and hash, keep the path.
  let path = trimmed;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    try {
      path = new URL(trimmed).pathname;
    } catch {
      return null;
    }
  } else {
    path = trimmed.split('#')[0].split('?')[0];
  }

  const match = PATH_PATTERN.exec(path);
  if (match) return match[1];

  // A bare id, but only when it is not some other path on the site: "/teatros"
  // names a page, not an event.
  if (!path.includes('/') && ID_PATTERN.test(path)) return path;

  return null;
}
