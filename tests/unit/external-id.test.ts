import {
  canonicalExternalId,
  planExternalIdMigration,
  type StoredShowIdentity,
} from '@/lib/scrapers/externalId';

// `Show.externalId` is the whole of what keeps one event to one tile, so the
// rule that decides when two hrefs are one page is pinned here. The case that
// forced it: tmlascondes.cl restyled its /estrenos/ links from www to bare, and
// four concerts — Gustavo Casenave among them — were listed twice on the same
// evening.

describe('canonicalExternalId', () => {
  it('reads a www host and a bare host as one page', () => {
    expect(canonicalExternalId('https://www.tmlascondes.cl/gustavo-casenave/')).toBe(
      canonicalExternalId('https://tmlascondes.cl/gustavo-casenave/')
    );
  });

  it('ignores a trailing slash', () => {
    expect(canonicalExternalId('https://gam.cl/evento/x/')).toBe('https://gam.cl/evento/x');
    expect(canonicalExternalId('https://gam.cl/evento/x')).toBe('https://gam.cl/evento/x');
  });

  it('ignores host case', () => {
    expect(canonicalExternalId('https://GAM.cl/evento/x')).toBe('https://gam.cl/evento/x');
  });

  it('keeps the fragment — icalScraper uses it as a last-resort id', () => {
    // A feed whose entries carry neither URL nor UID is identified by
    // `${feedUrl}#${summary}`; dropping the fragment would leave one row for
    // the entire calendar. See src/lib/scrapers/ical.ts.
    expect(canonicalExternalId('https://x.cl/feed.ics#Concierto')).toBe(
      'https://x.cl/feed.ics#Concierto'
    );
    expect(canonicalExternalId('https://x.cl/feed.ics#Concierto')).not.toBe(
      canonicalExternalId('https://x.cl/feed.ics#Ballet')
    );
  });

  it('keeps the path’s case — paths are case-sensitive', () => {
    expect(canonicalExternalId('https://gam.cl/Evento/X')).toBe('https://gam.cl/Evento/X');
    expect(canonicalExternalId('https://gam.cl/Evento/X')).not.toBe(
      canonicalExternalId('https://gam.cl/evento/x')
    );
  });

  it('drops the parameters that identify the click, not the event', () => {
    expect(canonicalExternalId('https://gam.cl/evento/x?utm_source=ig&fbclid=abc')).toBe(
      'https://gam.cl/evento/x'
    );
  });

  it('keeps the parameters that identify the event', () => {
    // sertex and puntoticket address a performance by query string; dropping it
    // would collapse a season into one row.
    expect(canonicalExternalId('https://sertex.stonline.cl/tmlc/Funciones?vprId=30783')).toBe(
      'https://sertex.stonline.cl/tmlc/Funciones?vprId=30783'
    );
  });

  it('keeps http and https apart — a scheme change is a different address', () => {
    expect(canonicalExternalId('http://gam.cl/evento/x')).not.toBe(
      canonicalExternalId('https://gam.cl/evento/x')
    );
  });

  it('keeps a non-default port', () => {
    expect(canonicalExternalId('https://gam.cl:8443/evento/x')).toBe('https://gam.cl:8443/evento/x');
  });

  it('leaves an id that is not a URL exactly as the source gave it', () => {
    // Eventbrite numeric ids, iCal UIDs and the `${feed}#${summary}` fallback
    // are already identities; there is nothing to canonicalise.
    expect(canonicalExternalId('  1234567890  ')).toBe('1234567890');
    expect(canonicalExternalId('evt-9f3a@teatro.cl')).toBe('evt-9f3a@teatro.cl');
  });

  it('is idempotent — a canonical id canonicalises to itself', () => {
    const once = canonicalExternalId('https://www.tmlascondes.cl/gustavo-casenave/?utm_medium=cpc');
    expect(canonicalExternalId(once)).toBe(once);
  });
});

// A scan repairs the venue it is about to scrape, because shipping the rule
// without the repair would have upserted a second copy of every stored row —
// the failure the rule exists to prevent, at the scale of the whole catalogue.

const JUNE = new Date('2026-06-30T06:49:38.000Z');
const AUGUST = new Date('2026-08-29T18:48:03.000Z');
const JULY = new Date('2026-07-15T00:00:00.000Z');

function row(over: Partial<StoredShowIdentity> & { id: string; externalId: string }): StoredShowIdentity {
  return { firstSeenAt: JUNE, lastSeenAt: AUGUST, ...over };
}

describe('planExternalIdMigration', () => {
  it('leaves a venue whose ids are already canonical alone', () => {
    const rows = [row({ id: 'a', externalId: 'https://gam.cl/evento/x' })];
    expect(planExternalIdMigration(rows)).toEqual({ renames: [], deleteIds: [] });
  });

  it('rewrites an id the current rule would spell differently', () => {
    const rows = [row({ id: 'a', externalId: 'https://www.tmlascondes.cl/pata-de-cabra/' })];
    expect(planExternalIdMigration(rows)).toEqual({
      renames: [{ id: 'a', externalId: 'https://tmlascondes.cl/pata-de-cabra', firstSeenAt: JUNE }],
      deleteIds: [],
    });
  });

  it('keeps the copy the source confirmed most recently', () => {
    // The www row went unseen once the listing switched; the bare row is the
    // URL the venue links today.
    const plan = planExternalIdMigration([
      row({ id: 'old', externalId: 'https://www.tmlascondes.cl/gustavo-casenave/', lastSeenAt: JULY }),
      row({ id: 'new', externalId: 'https://tmlascondes.cl/gustavo-casenave/', firstSeenAt: AUGUST }),
    ]);
    expect(plan.deleteIds).toEqual(['old']);
    expect(plan.renames).toHaveLength(1);
    expect(plan.renames[0].id).toBe('new');
    expect(plan.renames[0].externalId).toBe('https://tmlascondes.cl/gustavo-casenave');
  });

  it('carries the earlier first sighting onto the survivor', () => {
    // The event has been on offer since June whichever row recorded it, so the
    // merge must not make a months-old concert look newly announced.
    const plan = planExternalIdMigration([
      row({ id: 'old', externalId: 'https://www.x.cl/a/', firstSeenAt: JUNE, lastSeenAt: JULY }),
      row({ id: 'new', externalId: 'https://x.cl/a', firstSeenAt: AUGUST, lastSeenAt: AUGUST }),
    ]);
    expect(plan.renames).toEqual([{ id: 'new', externalId: 'https://x.cl/a', firstSeenAt: JUNE }]);
  });

  it('is idempotent — running it on its own result changes nothing', () => {
    const rows = [
      row({ id: 'old', externalId: 'https://www.x.cl/a/', lastSeenAt: JULY }),
      row({ id: 'new', externalId: 'https://x.cl/a', lastSeenAt: AUGUST }),
    ];
    const first = planExternalIdMigration(rows);
    const settled = rows
      .filter((r) => !first.deleteIds.includes(r.id))
      .map((r) => {
        const rename = first.renames.find((candidate) => candidate.id === r.id);
        return rename ? { ...r, ...rename } : r;
      });
    expect(planExternalIdMigration(settled)).toEqual({ renames: [], deleteIds: [] });
  });
});
