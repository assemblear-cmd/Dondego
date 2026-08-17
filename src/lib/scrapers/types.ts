// The shape every scraper adapter produces, kept in its own module so an
// adapter can import it without pulling in the orchestrator (and the Prisma
// client) that lives in scrapers/index.ts.

// A single repertoire entry as pulled from a source, before it is persisted as
// a Show row.
export interface ScrapedShow {
  externalId: string;
  title: string;
  description?: string | null;
  startsAt?: Date | null;
  endsAt?: Date | null;
  venue?: string | null;
  category?: string | null;
  // Controlled event-type slugs (see src/lib/taxonomy.ts). Optional: when an
  // adapter omits it — or only manages `otros` — runScrape derives it from
  // every signal the listing and its source carry.
  categories?: string[] | null;
  // schema.org @type values as published by the source ("MusicEvent"). Kept so
  // a source that says what its events are is believed over guesswork.
  schemaTypes?: string[] | null;
  priceText?: string | null;
  priceCents?: number | null;
  currency?: string;
  sourceUrl?: string | null;
  imageUrl?: string | null;
}

export interface TheaterScraper {
  key: string;
  fetchShows(theater: { website: string; eventSources?: string[] }): Promise<ScrapedShow[]>;
}
