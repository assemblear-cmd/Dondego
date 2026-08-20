import { ApiError } from '@/lib/api-error';
import type { ScrapeResult } from '@/lib/scrapers';

const { requireAdmin, runScrape, scrapeSource } = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  runScrape: vi.fn(),
  scrapeSource: vi.fn(),
}));

vi.mock('@/lib/authz', () => ({ requireAdmin }));
vi.mock('@/lib/scrapers', () => ({ runScrape, scrapeSource }));

import { POST } from '@/app/api/admin/sources/scan/route';
import type { NextRequest } from 'next/server';

function result(overrides: Partial<ScrapeResult> = {}): ScrapeResult {
  return {
    theater: 'teatro-ejemplo',
    ok: true,
    found: 5,
    upserted: 4,
    created: 2,
    skippedLinkless: 1,
    delisted: 0,
    prices: { ok: 4, corrected: 0, rejected: 0, unverified: 0 },
    priceIssues: [],
    ...overrides,
  };
}

/** A request whose JSON body is `body`; `undefined` stands for no body at all. */
function request(body?: unknown): NextRequest {
  return {
    json: async () => {
      if (body === undefined) throw new SyntaxError('Unexpected end of JSON input');
      return body;
    },
  } as unknown as NextRequest;
}

describe('admin sources scan route', () => {
  beforeEach(() => {
    requireAdmin.mockReset();
    runScrape.mockReset();
    scrapeSource.mockReset();
    requireAdmin.mockResolvedValue({ id: 'admin_1', role: 'admin' });
  });

  it('scans every source when no slug is given', async () => {
    runScrape.mockResolvedValue([result(), result({ theater: 'gam', created: 3 })]);

    const response = await POST(request({}));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.scope).toBe('all');
    expect(body.totals).toMatchObject({ sources: 2, created: 5, failed: 0 });
    expect(runScrape).toHaveBeenCalledOnce();
    expect(scrapeSource).not.toHaveBeenCalled();
  });

  it('treats a missing body as "scan everything"', async () => {
    runScrape.mockResolvedValue([]);

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(runScrape).toHaveBeenCalledOnce();
  });

  it('scans only the requested source when a slug is given', async () => {
    scrapeSource.mockResolvedValue(result({ theater: 'gam' }));

    const response = await POST(request({ slug: 'gam' }));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.scope).toBe('gam');
    expect(body.results).toHaveLength(1);
    expect(body.totals).toMatchObject({ sources: 1, created: 2 });
    expect(scrapeSource).toHaveBeenCalledWith('gam');
    expect(runScrape).not.toHaveBeenCalled();
  });

  it('counts a failed source without failing the request', async () => {
    scrapeSource.mockResolvedValue(
      result({ ok: false, found: 0, upserted: 0, created: 0, skippedLinkless: 0, error: 'HTTP 503' })
    );

    const response = await POST(request({ slug: 'gam' }));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.totals.failed).toBe(1);
    expect(body.results[0].error).toBe('HTTP 503');
  });

  it('404s on a slug no active source carries', async () => {
    scrapeSource.mockResolvedValue(null);

    const response = await POST(request({ slug: 'nope' }));

    expect(response.status).toBe(404);
  });

  it('does not scrape when the caller is not an admin', async () => {
    requireAdmin.mockRejectedValueOnce(new ApiError(403, 'Admin access required.'));

    const response = await POST(request({}));

    expect(response.status).toBe(403);
    expect(runScrape).not.toHaveBeenCalled();
    expect(scrapeSource).not.toHaveBeenCalled();
  });
});
