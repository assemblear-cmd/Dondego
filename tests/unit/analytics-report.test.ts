import { internalReferrerPath, isAdminPath, normalizePath, pageKind } from '@/lib/analytics/paths';
import {
  buildReportRequests,
  parsePeriod,
  shapeReport,
  type RunReportResponse,
} from '@/lib/analytics/report';

// The half of the analytics page that never touches the network: which
// questions it puts to Google Analytics, and what it makes of the rows that
// come back. The answers below are made up, in the shape the API answers in.

/** An API answer: every value a string, the way the API sends them. */
function answer(rows: Array<[dims: string[], metrics: number[]]>, rowCount = rows.length): RunReportResponse {
  return {
    rows: rows.map(([dims, metrics]) => ({
      dimensionValues: dims.map((value) => ({ value })),
      metricValues: metrics.map((value) => ({ value: String(value) })),
    })),
    rowCount,
  };
}

describe('normalizePath', () => {
  it('drops the query, the fragment and a trailing slash', () => {
    expect(normalizePath('/calendario?vibe=gratis')).toBe('/calendario');
    expect(normalizePath('/calendario#hoy')).toBe('/calendario');
    expect(normalizePath('/calendario/')).toBe('/calendario');
    expect(normalizePath('/')).toBe('/');
  });

  it('counts the language versions of a page as that page', () => {
    expect(normalizePath('/en/calendario')).toBe('/calendario');
    expect(normalizePath('/es/shows/abc')).toBe('/shows/abc');
    expect(normalizePath('/en')).toBe('/');
    // A page that merely starts with the same letters is not a language.
    expect(normalizePath('/entradas')).toBe('/entradas');
  });

  it('has no page for a hit that carried none', () => {
    expect(normalizePath('(not set)')).toBeNull();
    expect(normalizePath('')).toBeNull();
    expect(normalizePath(undefined)).toBeNull();
    expect(normalizePath('https://elsewhere.example/x')).toBeNull();
  });

  it('never hands back an address that would link to another site', () => {
    // The report renders a path as a link. `//host` as an href is another
    // site, and a browser reads a backslash as a slash and drops a tab.
    expect(normalizePath('//elsewhere.example/x')).toBe('/elsewhere.example/x');
    expect(normalizePath('/\\elsewhere.example')).toBeNull();
    expect(normalizePath('/\t/elsewhere.example')).toBeNull();
  });
});

describe('internalReferrerPath', () => {
  it('reads a referrer on the same site as a page of it', () => {
    expect(internalReferrerPath('https://dondego.cl/calendario?vibe=gratis', 'dondego.cl')).toBe('/calendario');
    expect(internalReferrerPath('https://dondego.cl/en/shows/abc', 'dondego.cl')).toBe('/shows/abc');
  });

  it('treats the www address and the bare one as one site', () => {
    expect(internalReferrerPath('https://www.dondego.cl/', 'dondego.cl')).toBe('/');
    expect(internalReferrerPath('https://dondego.cl/', 'WWW.dondego.cl')).toBe('/');
  });

  it('has nothing for a visitor who came from somewhere else, or from nowhere', () => {
    expect(internalReferrerPath('https://chatgpt.com/', 'dondego.cl')).toBeNull();
    expect(internalReferrerPath('https://dondego.cl.elsewhere.example/', 'dondego.cl')).toBeNull();
    expect(internalReferrerPath('', 'dondego.cl')).toBeNull();
    expect(internalReferrerPath('not a url', 'dondego.cl')).toBeNull();
    expect(internalReferrerPath('https://dondego.cl/', '')).toBeNull();
  });
});

describe('pageKind', () => {
  it('counts every event, day, venue and artist as one kind of page', () => {
    expect(pageKind('/artistas/pixies')).toBe(pageKind('/artistas/zayn'));
    expect(pageKind('/shows/abc')).toBe(pageKind('/shows/xyz'));
    expect(pageKind('/calendario/2026-12-20')).toBe(pageKind('/calendario/2026-12-21/musica'));
    expect(pageKind('/lugares/teatro-municipal')).toContain('/lugares/');
  });

  it('leaves a page that stands alone as itself', () => {
    expect(pageKind('/calendario')).toBe('/calendario');
    expect(pageKind('/')).toBe('/');
    expect(pageKind('/fin-de-semana')).toBe('/fin-de-semana');
  });

  it('knows the admin console from a visitor page', () => {
    expect(isAdminPath('/admin')).toBe(true);
    expect(isAdminPath('/admin/events/abc')).toBe(true);
    expect(isAdminPath('/administracion')).toBe(false);
  });
});

describe('parsePeriod', () => {
  it('accepts the periods the page offers', () => {
    expect(parsePeriod('7')).toBe(7);
    expect(parsePeriod('90')).toBe(90);
    expect(parsePeriod(['90', '7'])).toBe(90);
  });

  it('falls back to 28 days for anything else', () => {
    for (const raw of [undefined, '', '5', '-7', '28 days', '1e2', 'DROP TABLE']) {
      expect(parsePeriod(raw)).toBe(28);
    }
  });
});

describe('buildReportRequests', () => {
  const requests = buildReportRequests(28);

  it('asks for whole days ending yesterday, in every report', () => {
    for (const request of Object.values(requests)) {
      expect(request.dateRanges).toEqual([{ startDate: '28daysAgo', endDate: 'yesterday' }]);
    }
  });

  it('counts only clicks that leave the site as outbound', () => {
    expect(requests.outbound.dimensions).toEqual([{ name: 'linkDomain' }]);
    expect(requests.outbound.dimensionFilter).toEqual({
      filter: { fieldName: 'eventName', stringFilter: { matchType: 'EXACT', value: 'click' } },
    });
  });

  it('asks for the title of each page along with its address', () => {
    expect(requests.pages.dimensions).toEqual([{ name: 'pagePath' }, { name: 'pageTitle' }]);
    expect(requests.pages.metrics).toEqual([{ name: 'screenPageViews' }]);
  });

  it('reads each view together with where it was reached from', () => {
    expect(requests.transitions.dimensions).toEqual([
      { name: 'pageReferrer' },
      { name: 'pagePath' },
      { name: 'hostName' },
    ]);
    expect(requests.transitions.orderBys).toEqual([{ desc: true, metric: { metricName: 'screenPageViews' } }]);
    // An int64 travels as a string in the API's JSON.
    expect(requests.transitions.limit).toBe('10000');
  });
});

describe('shapeReport', () => {
  const responses = {
    totals: answer([[[], [100, 80, 300, 60]]]),
    pages: answer([
      [['/calendario', 'Calendario | DondeGO'], [120]],
      [['/', 'DondeGO'], [50]],
      [['/shows/a', 'Concierto de Navidad | DondeGO'], [25]],
      [['/en/calendario', 'Calendar | DondeGO'], [30]],
      [['/shows/b', '(not set)'], [20]],
      // The same event, seen in English and under the name it had before.
      [['/en/shows/a', 'Christmas Concert | DondeGO'], [10]],
      [['/shows/a', 'Concierto | DondeGO'], [5]],
      [['/admin/events', 'Admin | DondeGO'], [9]],
      [['(not set)', ''], [3]],
    ]),
    sources: answer([
      [['AI Assistant', 'chatgpt.com / referral'], [60, 30]],
      [['Direct', '(direct) / (none)'], [25, 10]],
      [['Organic Search', 'google / organic'], [10, 8]],
      [['Organic Search', 'bing / organic'], [5, 4]],
    ]),
    landings: answer([
      [['/calendario'], [50]],
      [['/'], [30]],
      [['/en/calendario'], [10]],
      [['(not set)'], [4]],
    ]),
    outbound: answer([
      [['ticketplus.cl'], [30]],
      [['ticketmaster.cl'], [12]],
      [[''], [5]],
      [['(not set)'], [2]],
    ]),
    transitions: answer([
      [['https://chatgpt.com/', '/calendario', 'dondego.cl'], [60]],
      [['https://dondego.cl/calendario', '/calendario', 'dondego.cl'], [40]],
      [['', '/', 'dondego.cl'], [30]],
      [['https://dondego.cl/calendario?vibe=gratis', '/shows/a', 'dondego.cl'], [25]],
      [['https://dondego.cl/shows/a', '/calendario', 'dondego.cl'], [15]],
      [['https://www.dondego.cl/calendario', '/shows/b', 'dondego.cl'], [10]],
      [['https://dondego.cl/shows/a', '/shows/b', 'dondego.cl'], [5]],
      [['https://dondego.cl/', '/admin', 'dondego.cl'], [4]],
      [['https://dondego.cl/admin', '/', 'dondego.cl'], [3]],
    ]),
  };

  const report = shapeReport(28, responses);

  it('reads the totals as numbers', () => {
    expect(report.days).toBe(28);
    expect(report.totals).toEqual({ sessions: 100, visitors: 80, views: 300, engagedSessions: 60 });
  });

  it('ranks pages by views, with language versions merged and the admin console left out', () => {
    expect(report.pages.map(({ path, views }) => ({ path, views }))).toEqual([
      { path: '/calendario', views: 150 },
      { path: '/', views: 50 },
      { path: '/shows/a', views: 40 },
      { path: '/shows/b', views: 20 },
    ]);
  });

  it('names each page by the title most of its views carried', () => {
    const titles = Object.fromEntries(report.pages.map((row) => [row.path, row.title]));

    expect(titles).toEqual({
      '/calendario': 'Calendario | DondeGO',
      '/': 'DondeGO',
      // 25 views in Spanish against 10 in English and 5 under an older name.
      '/shows/a': 'Concierto de Navidad | DondeGO',
      // Analytics recorded no title for it, so the address stands alone.
      '/shows/b': undefined,
    });
  });

  it('adds sources up into channels and keeps the sources themselves', () => {
    expect(report.channels).toEqual([
      { channel: 'AI Assistant', sessions: 60 },
      { channel: 'Direct', sessions: 25 },
      { channel: 'Organic Search', sessions: 15 },
    ]);
    expect(report.sources[0]).toEqual({
      channel: 'AI Assistant',
      source: 'chatgpt.com / referral',
      sessions: 60,
      engagedSessions: 30,
    });
    expect(report.sources.map((row) => row.source)).toEqual([
      'chatgpt.com / referral',
      '(direct) / (none)',
      'google / organic',
      'bing / organic',
    ]);
  });

  it('ranks the pages visits begin on', () => {
    expect(report.landings).toEqual([
      { path: '/calendario', sessions: 60, title: 'Calendario | DondeGO' },
      { path: '/', sessions: 30, title: 'DondeGO' },
    ]);
  });

  it('counts movement between kinds of page, and only movement inside the site', () => {
    const events = pageKind('/shows/a');
    expect(report.transitions).toEqual([
      // Two rows, one of them with a query string and one from the www host.
      { from: '/calendario', to: events, views: 35 },
      { from: events, to: '/calendario', views: 15 },
      { from: events, to: events, views: 5 },
    ]);
    // Not a step: arriving from another site, arriving from nowhere, the same
    // address again, and anything to or from the admin console.
    expect(report.transitions.some((row) => row.from === row.to && row.from === '/calendario')).toBe(false);
    expect(JSON.stringify(report.transitions)).not.toContain('/admin');
  });

  it('estimates where visits end as the views nothing was reached from', () => {
    expect(report.exits).toEqual([
      // 150 views; 75 later views name it as their referrer — the reload-like
      // 40 included, because a visitor who toggled a filter did not leave.
      { page: '/calendario', views: 150, exits: 75 },
      // 50 views; 4 went on (into the admin console, which still is not leaving).
      { page: '/', views: 50, exits: 46 },
      // /shows/a: 40 views, 20 went on. /shows/b: 20 views, none did.
      { page: pageKind('/shows/a'), views: 60, exits: 40 },
    ]);
  });

  it('never reports more onward steps than views as a negative exit count', () => {
    const odd = shapeReport(7, {
      pages: answer([[['/calendario'], [10]]]),
      transitions: answer([[['https://dondego.cl/calendario', '/shows/a', 'dondego.cl'], [25]]]),
    });
    expect(odd.exits).toEqual([]);
  });

  it('ranks the sites that links lead to, without the unnamed ones', () => {
    expect(report.outbound).toEqual([
      { domain: 'ticketplus.cl', clicks: 30 },
      { domain: 'ticketmaster.cl', clicks: 12 },
    ]);
    expect(report.outboundClicks).toBe(42);
  });

  it('says so when a report it subtracts from was cut short', () => {
    expect(report.partial).toBe(false);
    expect(shapeReport(28, { ...responses, transitions: answer([], 10001) }).partial).toBe(true);
    expect(shapeReport(28, { ...responses, pages: answer([[['/'], [1]]], 9000) }).partial).toBe(true);
  });

  it('makes an empty report out of empty answers', () => {
    const empty = shapeReport(90, {});
    expect(empty.totals).toEqual({ sessions: 0, visitors: 0, views: 0, engagedSessions: 0 });
    expect(empty.pages).toEqual([]);
    expect(empty.transitions).toEqual([]);
    expect(empty.exits).toEqual([]);
    expect(empty.outboundClicks).toBe(0);
    expect(empty.partial).toBe(false);
  });

  it('reads a value that is not a count as zero', () => {
    const odd = shapeReport(7, {
      totals: { rows: [{ metricValues: [{ value: 'NaN' }, { value: '-4' }, {}, { value: '12' }] }] },
    });
    expect(odd.totals).toEqual({ sessions: 0, visitors: 0, views: 0, engagedSessions: 12 });
  });
});
