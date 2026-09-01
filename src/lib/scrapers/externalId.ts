// The identity a scraped show is stored under.
//
// `Show.externalId` is one half of `@@unique([theaterId, externalId])`, so it
// is the whole of what stops one event from being listed twice. Every adapter
// fills it with the event's own page URL, taken verbatim from the source's
// markup — and a URL taken verbatim is not an identity. The same page is
// reachable as `https://www.tmlascondes.cl/gustavo-casenave/` and as
// `https://tmlascondes.cl/gustavo-casenave/`, both answering 200, and when
// tmlascondes.cl switched the hrefs on its /estrenos/ listing from the first
// form to the second, every show on that page was read as new: four concerts —
// Gustavo Casenave among them — appeared twice on the same day, at the same
// venue, at the same hour, for the same price.
//
// Nothing downstream could have caught it. Retirement (see staleShows.ts) only
// takes a row off the site once its page answers 404/410, and the abandoned
// www URLs answered 200 by redirecting to their twins — correctly, and
// forever. So the fix belongs here, at the point identity is decided: two URLs
// that address one page have to canonicalise to one string.
//
// Applied centrally in runScrape rather than in each adapter, for the same
// reason covers and prices are: it is the one place a scraped value becomes a
// stored one, and a rule that lives in twenty parsers is twenty rules.

// Parameters that identify the click, not the page. A listing that starts
// tagging its own links would otherwise re-create the whole catalogue.
const TRACKING_PARAM_RE = /^(?:utm_|_ga$|_gl$|fbclid$|gclid$|mc_[ce]id$|ref$|source$)/i;

/**
 * The stable identity of a scraped event, given whatever string the adapter
 * pulled out of the source.
 *
 * URLs are reduced to the page they address: scheme and host lowercased, a
 * leading `www.` dropped, a default port dropped, tracking parameters dropped,
 * and one trailing slash removed. The path's case is left alone — paths are
 * case-sensitive, and lowercasing them would merge two genuinely different
 * pages. So is the fragment: a browser never sends it, but icalScraper falls
 * back to `${feedUrl}#${summary}` for a feed whose entries carry neither URL
 * nor UID, and dropping it there would collapse a whole calendar into one row.
 *
 * Anything that is not an http(s) URL — an iCal UID, an Eventbrite numeric id,
 * one of those fallbacks — is already an identity from the source and is
 * returned trimmed, unchanged.
 */
export function canonicalExternalId(raw: string): string {
  const value = raw.trim();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return value;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return value;

  url.username = '';
  url.password = '';
  url.hostname = url.hostname.replace(/^www\./i, '');
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAM_RE.test(key)) url.searchParams.delete(key);
  }
  // A site is free to link the same page with and without its trailing slash.
  // `url.host` keeps a meaningful port and has already dropped :80 and :443.
  const path = url.pathname.replace(/\/+$/, '');
  return `${url.protocol}//${url.host}${path}${url.search}${url.hash}`;
}

// ---- Rows written before the rule existed ----------------------------------
//
// Canonicalising the write side alone is not enough, and the failure is worse
// than the bug it fixes: every stored row is keyed under a string the scraper
// will no longer produce, so the first scan after the change would upsert a
// *second* copy of the entire catalogue, and retirement could not clear the
// first — those pages still answer 200. So each scan repairs the venue it is
// about to scrape, from the id list it already reads to count new shows. There
// is no deploy step to remember and no window in which the site is doubled.
//
// The repair runs before the venue is fetched, and that ordering is the rule,
// not an accident of where the line sits. A venue that has stopped answering
// still has rows on the site, and they are the rows least likely to be fixed
// by anything else: tmlascondes.cl answered the cron with 403 for three days
// while seven of its concerts were listed twice, because the repair was one
// line below the fetch that threw. Reading our own table needs nobody's
// permission, so it does not wait on a stranger's server.

/** A stored row, as much of one as deciding its identity needs. */
export interface StoredShowIdentity {
  id: string;
  externalId: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
}

export interface ExternalIdMigration {
  /** Rows whose stored id is not the one today's rule would give them. */
  renames: { id: string; externalId: string; firstSeenAt: Date }[];
  /** Rows that turned out to be a second copy of a row in `renames`. */
  deleteIds: string[];
}

/**
 * What it takes to bring one venue's stored ids up to the current rule.
 *
 * Where two rows canonicalise to the same id they are the same event, and the
 * survivor is the one the source confirmed most recently — that is the URL it
 * links today. It inherits the earlier `firstSeenAt`, because the event has
 * been on offer since the first sighting whichever row recorded it.
 *
 * Pure, so the same decision can be replayed and read before it is applied;
 * the writes are the caller's (see runScrape and prisma/canonicalize-show-ids.ts).
 */
export function planExternalIdMigration(rows: StoredShowIdentity[]): ExternalIdMigration {
  const groups = new Map<string, StoredShowIdentity[]>();
  for (const row of rows) {
    const canonical = canonicalExternalId(row.externalId);
    groups.set(canonical, [...(groups.get(canonical) ?? []), row]);
  }

  const renames: ExternalIdMigration['renames'] = [];
  const deleteIds: string[] = [];

  for (const [canonical, group] of groups) {
    const [keep, ...drop] = [...group].sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime());
    for (const row of drop) deleteIds.push(row.id);
    const firstSeenAt = group.reduce(
      (earliest, row) => (row.firstSeenAt < earliest ? row.firstSeenAt : earliest),
      keep.firstSeenAt
    );
    if (keep.externalId !== canonical || firstSeenAt.getTime() !== keep.firstSeenAt.getTime()) {
      renames.push({ id: keep.id, externalId: canonical, firstSeenAt });
    }
  }

  return { renames, deleteIds };
}
