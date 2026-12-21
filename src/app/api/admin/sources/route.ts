import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { boundedArray } from '@/lib/bounded-array';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireAdmin } from '@/lib/authz';
import {
  MAX_SOURCE_NAME_CHARS,
  baseSourceSlug,
  hostLabel,
  htmlTitle,
  nameFromTitle,
  parseLocationCategories,
  parseSourceUrl,
} from '@/lib/data/sourceInput';
import { extractJsonLdEventsFromHtml } from '@/lib/scrapers';

// Register a new event source (venue, concert hall, theater…) from a link an
// admin pasted on /admin/sources. The row is a Theater with `adapter: null`, so
// the daily scrape cron picks it up with the generic schema.org/JSON-LD
// extractor; a bespoke adapter can be added later without touching this row.

export const dynamic = 'force-dynamic';

const SCRAPER_UA = 'AfishaBot/1.0 (+https://expresscarwash.cl; theater repertoire aggregator)';
const PROBE_TIMEOUT_MS = 12000;

const addSourceSchema = z.object({
  url: z.string().min(1, 'Paste a link to the venue or its events listing.').max(2000),
  name: z.string().max(MAX_SOURCE_NAME_CHARS).optional(),
  city: z.string().max(120).optional(),
  categories: boundedArray(z.string().max(60), { max: 10 }).optional(),
  // Set by the "Add anyway" button after the page failed to answer.
  force: z.boolean().optional(),
});

type Probe = {
  reachable: boolean;
  title: string | null;
  events: number;
  error: string | null;
};

/**
 * One GET of the pasted page: proves the scraper can reach it, and counts the
 * schema.org events the generic adapter would find there. Purely advisory — the
 * source is still worth storing when the count is 0 (it may need an adapter).
 */
async function probeSource(url: string): Promise<Probe> {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': SCRAPER_UA },
      cache: 'no-store',
      redirect: 'follow',
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (!res.ok) {
      return {
        reachable: false,
        title: null,
        events: 0,
        error: `The page answered HTTP ${res.status}.`,
      };
    }
    const html = await res.text();
    return {
      reachable: true,
      title: htmlTitle(html),
      events: extractJsonLdEventsFromHtml(html, url).length,
      error: null,
    };
  } catch (error) {
    const reason =
      error instanceof Error && error.name === 'TimeoutError' ? 'timed out' : 'could not be opened';
    return { reachable: false, title: null, events: 0, error: `The page ${reason}.` };
  }
}

/** First free slug in the `base`, `base-2`, `base-3`… series. */
async function uniqueSlug(base: string): Promise<string> {
  const taken = new Set(
    (
      await prisma.theater.findMany({
        where: { slug: { startsWith: base } },
        select: { slug: true },
      })
    ).map((theater) => theater.slug)
  );
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();

    const parsed = addSourceSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid payload.');
    }

    const link = parseSourceUrl(parsed.data.url);
    if (!link.ok) throw new ApiError(400, link.error);
    const url = link.url;

    // The same link twice — including a source added earlier as a plain website.
    const existing = await prisma.theater.findFirst({
      where: { OR: [{ website: url }, { eventSources: { has: url } }] },
      select: { slug: true, name: true, isActive: true },
    });
    if (existing) {
      throw new ApiError(
        409,
        `Already tracked as "${existing.name}" (${existing.slug})${
          existing.isActive ? '' : ', currently inactive'
        }.`
      );
    }

    // A second link into a venue that is already tracked (its cartelera on top
    // of its homepage) is sometimes deliberate, so this one is a warning the
    // admin can wave through rather than a hard stop.
    const host = hostLabel(url);
    const sameHost = await prisma.theater.findFirst({
      where: { website: { contains: host, mode: 'insensitive' } },
      select: { slug: true, name: true },
    });
    if (sameHost && !parsed.data.force) {
      return NextResponse.json(
        {
          error: `${host} is already tracked as "${sameHost.name}" (${sameHost.slug}). Add it anyway if this is a different events page for the same venue.`,
          canForce: true,
        },
        { status: 409 }
      );
    }

    const probe = await probeSource(url);
    if (!probe.reachable && !parsed.data.force) {
      // 422 + canForce: the admin decides whether a source we cannot open right
      // now (bot wall, temporary outage) is still worth storing.
      return NextResponse.json(
        {
          error: `${probe.error} Add it anyway if the site is only blocking us for now.`,
          canForce: true,
        },
        { status: 422 }
      );
    }

    const requestedName = parsed.data.name?.trim() || null;
    const name = requestedName ?? nameFromTitle(probe.title) ?? hostLabel(url);
    const slug = await uniqueSlug(baseSourceSlug(url, requestedName));

    const source = await prisma.theater.create({
      data: {
        slug,
        name: name.slice(0, MAX_SOURCE_NAME_CHARS),
        website: url,
        eventSources: [url],
        city: parsed.data.city?.trim() || 'Santiago',
        categories: parseLocationCategories(parsed.data.categories),
        // No bespoke parser yet: runScrape falls back to the generic JSON-LD adapter.
        adapter: null,
        isActive: true,
      },
      select: { slug: true, name: true, website: true, categories: true },
    });

    return NextResponse.json({ ok: true, source, probe }, { status: 201 });
  } catch (error) {
    return errorHandler(error);
  }
}
