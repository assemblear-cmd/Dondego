import { renderToStaticMarkup } from 'react-dom/server';
import type { AnalyticsResult } from '@/lib/analytics/load';
import type { AnalyticsReport } from '@/lib/analytics/report';

// What an admin sees under /admin/analytics in each state the page can be in:
// Analytics not connected, connected wrongly, refusing, and answering. Google
// is not involved — the loader is replaced, and has tests of its own.
const { loadAnalytics, requireAdminPage } = vi.hoisted(() => ({
  loadAnalytics: vi.fn(),
  requireAdminPage: vi.fn(),
}));

vi.mock('@/lib/analytics/load', () => ({ loadAnalytics }));
vi.mock('@/lib/admin/guard', () => ({ requireAdminPage }));

import AdminAnalyticsPage from '@/app/[locale]/admin/analytics/page';

const REPORT: AnalyticsReport = {
  days: 28,
  totals: { sessions: 1234, visitors: 987, views: 4321, engagedSessions: 617 },
  pages: [
    { path: '/calendario', views: 2430, title: 'Calendario | DondeGO' },
    { path: '/', views: 420 },
    { path: '/shows/cmb7x2k1p0003', views: 96, title: 'Concierto de Navidad | DondeGO' },
  ],
  channels: [{ channel: 'AI Assistant', sessions: 800 }],
  sources: [{ channel: 'AI Assistant', source: 'chatgpt.com / referral', sessions: 800, engagedSessions: 200 }],
  landings: [{ path: '/calendario', sessions: 969 }],
  transitions: [{ from: '/calendario', to: '/shows/… (event pages)', views: 812 }],
  exits: [{ page: '/calendario', views: 2430, exits: 446 }],
  outbound: [{ domain: 'ticketplus.cl', clicks: 296 }],
  outboundClicks: 720,
  partial: false,
};

function ready(report: Partial<AnalyticsReport> = {}): AnalyticsResult {
  return { state: 'ready', propertyId: '123456789', report: { ...REPORT, ...report } };
}

async function render(result: AnalyticsResult, days?: string): Promise<string> {
  loadAnalytics.mockResolvedValue(result);
  return renderToStaticMarkup(
    await AdminAnalyticsPage({ searchParams: Promise.resolve(days === undefined ? {} : { days }) })
  );
}

beforeEach(() => {
  loadAnalytics.mockReset();
  requireAdminPage.mockReset();
  requireAdminPage.mockResolvedValue({ id: 'admin_1', role: 'admin' });
});

describe('the analytics page before Analytics is connected', () => {
  it('explains how to connect it and names what is missing', async () => {
    const html = await render({ state: 'unset', missing: ['GA4_PROPERTY_ID', 'GA4_SERVICE_ACCOUNT_KEY'] });

    expect(html).toContain('Connect Google Analytics');
    expect(html).toContain('Google Analytics Data API');
    expect(html).toContain('Viewer');
    expect(html).toContain('Not set yet: GA4_PROPERTY_ID, GA4_SERVICE_ACCOUNT_KEY.');
    // Nothing to choose a period of yet.
    expect(html).not.toContain('Last 7 days');
  });

  it('says what is wrong with a value that cannot work', async () => {
    const html = await render({ state: 'invalid', problem: 'GA4_PROPERTY_ID must be the numeric property ID.' });

    expect(html).toContain('GA4_PROPERTY_ID must be the numeric property ID.');
    expect(html).not.toContain('Connect Google Analytics');
  });
});

describe('the analytics page when Google refuses', () => {
  it("shows Google's reason, what to check, and leaves the periods to retry with", async () => {
    const html = await render({ state: 'failed', problem: 'Google answered with HTTP 403: no access.' });

    expect(html).toContain('Google Analytics did not answer');
    expect(html).toContain('Google answered with HTTP 403: no access.');
    expect(html).toContain('Property access management');
    expect(html).toContain('Last 28 days');
  });

  it('prints the reason as text, whatever it contains', async () => {
    const html = await render({ state: 'failed', problem: '<img src=x onerror=alert(1)>' });

    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});

describe('the analytics page with a report', () => {
  it('leads with the totals, written the way people read numbers', async () => {
    const html = await render(ready());

    expect(html).toContain('1,234');
    expect(html).toContain('987');
    expect(html).toContain('4,321');
    // 617 of 1,234 visits were engaged.
    expect(html).toContain('50%');
  });

  it('answers the four questions it exists for', async () => {
    const html = await render(ready());

    for (const title of [
      'Most visited pages',
      'How visitors arrive',
      'First page of a visit',
      'Where they go next',
      'Where visits end',
      'Links that lead off the site',
    ]) {
      expect(html).toContain(title);
    }

    expect(html).toContain('2,430');
    expect(html).toContain('chatgpt.com / referral');
    expect(html).toContain('25% engaged');
    expect(html).toContain('/shows/… (event pages)');
    // 446 of 2,430 views were the last of their visit.
    expect(html).toContain('18% of 2,430 views');
    expect(html).toContain('720 clicks on links to other sites');
    expect(html).toContain('ticketplus.cl');
  });

  it('links each page in a new tab, with a plain anchor', async () => {
    const html = await render(ready());

    expect(html).toContain('<a href="/calendario" target="_blank" rel="noopener noreferrer"');
  });

  it('says which event an address of letters and digits is', async () => {
    const html = await render(ready());

    expect(html).toContain('/shows/cmb7x2k1p0003');
    expect(html).toContain('Concierto de Navidad | DondeGO');
  });

  it('sizes each bar against the longest one in its list', async () => {
    const html = await render(ready());

    // /calendario is the longest of the page list; / is 420 of 2,430.
    expect(html).toContain('width:100%');
    expect(html).toContain(`width:${(420 / 2430) * 100}%`);
  });

  it('asks for the period in the address, and for 28 days when there is none it knows', async () => {
    await render(ready(), '90');
    expect(loadAnalytics).toHaveBeenLastCalledWith(90);

    await render(ready(), 'forever');
    expect(loadAnalytics).toHaveBeenLastCalledWith(28);

    await render(ready());
    expect(loadAnalytics).toHaveBeenLastCalledWith(28);
  });

  it('marks the chosen period among the three', async () => {
    const html = await render(ready({ days: 7 }), '7');

    expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*>Last 7 days<\/a>/);
    expect(html).toContain('href="/admin/analytics?days=28"');
    expect(html).toContain('href="/admin/analytics?days=90"');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  });

  it('points at the same property in Google Analytics for everything else', async () => {
    const html = await render(ready());

    expect(html).toContain('href="https://analytics.google.com/analytics/web/#/p123456789/');
  });

  it('warns when the exit estimate was made from a cut-short report', async () => {
    expect(await render(ready())).not.toContain('runs high');
    expect(await render(ready({ partial: true }))).toContain('runs high');
  });

  it('prints a source name as text, whatever a visitor managed to have recorded', async () => {
    const html = await render(
      ready({
        sources: [{ channel: 'Referral', source: '<script>alert(1)</script>', sessions: 1, engagedSessions: 0 }],
      })
    );

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('says so when the period has no visits at all', async () => {
    const html = await render(
      ready({
        totals: { sessions: 0, visitors: 0, views: 0, engagedSessions: 0 },
        pages: [],
        channels: [],
        sources: [],
        landings: [],
        transitions: [],
        exits: [],
        outbound: [],
        outboundClicks: 0,
      })
    );

    expect(html).toContain('no visits recorded for this period');
    expect(html).not.toContain('Most visited pages');
  });
});

describe('who may read the analytics page', () => {
  it('asks Analytics nothing for someone who is not an admin', async () => {
    requireAdminPage.mockRejectedValue(new Error('not-found'));
    loadAnalytics.mockResolvedValue(ready());

    await expect(AdminAnalyticsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('not-found');
    expect(loadAnalytics).not.toHaveBeenCalled();
  });
});
