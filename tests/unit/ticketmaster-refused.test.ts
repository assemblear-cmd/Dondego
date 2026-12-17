import { ticketmasterCatalog } from '@/lib/scrapers/ticketmaster';
import { fetchJson } from '@/lib/scrapers/http';

// From 8 October 2026 ticketmaster.cl answered every catalogue search with
// 403 {"error":"request_rejected"}. Each failure was swallowed term by term, so
// the scan recorded a clean run that found nothing and the source read as
// healthy for ten weeks. See src/lib/scrapers/ticketmaster.ts.

vi.mock('@/lib/scrapers/http', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/scrapers/http')>()),
  fetchJson: vi.fn(),
}));

const fetchJsonMock = vi.mocked(fetchJson);

describe('ticketmasterCatalog', () => {
  beforeEach(() => {
    fetchJsonMock.mockReset();
  });

  it('fails, with the reason, when every search is refused', async () => {
    fetchJsonMock.mockImplementation(async (url: string) => {
      throw new Error(`HTTP 403 fetching ${url}`);
    });

    await expect(ticketmasterCatalog()).rejects.toThrow(/all 36 catalogue searches refused — HTTP 403/);
  });

  it('reads an answered sweep that matched nothing as an empty catalogue', async () => {
    fetchJsonMock.mockResolvedValue({ eventCount: 0, eventList: [] });

    await expect(ticketmasterCatalog()).resolves.toEqual([]);
  });

  it('carries on when only some terms fail', async () => {
    fetchJsonMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/a')) return { eventList: [{ id: 7, link: 'ejemplo', name: 'Ejemplo' }] };
      throw new Error(`HTTP 500 fetching ${url}`);
    });

    expect((await ticketmasterCatalog()).map((event) => event.id)).toEqual([7]);
  });
});
