import { internalReferrerPath, isAdminPath, normalizePath, pageKind } from './paths';

// What the admin's analytics page asks Google Analytics, and what it makes of
// the answer. Nothing here touches the network: one half builds the questions,
// the other turns rows of strings into the four things the page is for — which
// pages are visited, how visitors arrive, where they go next, how they leave.

export const PERIODS = [7, 28, 90] as const;
export type PeriodDays = (typeof PERIODS)[number];
export const DEFAULT_PERIOD: PeriodDays = 28;

/** The period a `?days=` value names; anything else is the default one. */
export function parsePeriod(raw: string | string[] | undefined): PeriodDays {
  const days = Number(Array.isArray(raw) ? raw[0] : raw);
  return (PERIODS as readonly number[]).includes(days) ? (days as PeriodDays) : DEFAULT_PERIOD;
}

// The slice of the Data API's RunReportRequest / RunReportResponse this module
// uses. Field names are the API's own.
export type RunReportRequest = {
  dateRanges: Array<{ startDate: string; endDate: string }>;
  dimensions?: Array<{ name: string }>;
  metrics: Array<{ name: string }>;
  dimensionFilter?: {
    filter: { fieldName: string; stringFilter: { matchType: 'EXACT'; value: string } };
  };
  orderBys?: Array<{ desc: boolean; metric: { metricName: string } }>;
  /** An int64, which the API's JSON carries as a string. */
  limit?: string;
};

export type RunReportResponse = {
  rows?: Array<{
    dimensionValues?: Array<{ value?: string }>;
    metricValues?: Array<{ value?: string }>;
  }>;
  /** Rows the query matched, however many of them `limit` let through. */
  rowCount?: number;
};

export const REPORT_KEYS = ['totals', 'pages', 'sources', 'landings', 'outbound', 'transitions'] as const;
export type ReportKey = (typeof REPORT_KEYS)[number];

// Ceilings, not expectations. `pages` and `transitions` are read whole because
// the exit estimate subtracts one from the other; when either is cut short the
// report says so instead of showing a number that only looks exact.
const ROW_LIMITS = { pages: 5000, sources: 1000, landings: 1000, outbound: 100, transitions: 10000 };

function ranked(
  days: PeriodDays,
  dimensions: string[],
  metrics: string[],
  limit: number
): RunReportRequest {
  return {
    // Whole days only, ending yesterday — the same window Analytics' own
    // "last N days" shows, so the two can be held against each other.
    dateRanges: [{ startDate: `${days}daysAgo`, endDate: 'yesterday' }],
    dimensions: dimensions.map((name) => ({ name })),
    metrics: metrics.map((name) => ({ name })),
    orderBys: [{ desc: true, metric: { metricName: metrics[0] } }],
    limit: String(limit),
  };
}

export function buildReportRequests(days: PeriodDays): Record<ReportKey, RunReportRequest> {
  return {
    totals: {
      dateRanges: [{ startDate: `${days}daysAgo`, endDate: 'yesterday' }],
      metrics: ['sessions', 'activeUsers', 'screenPageViews', 'engagedSessions'].map((name) => ({ name })),
    },
    // The title rides along because the address of an event page is an opaque
    // id. The title recorded with the view says which event it was — and still
    // does after the event is over and its page is gone.
    pages: ranked(days, ['pagePath', 'pageTitle'], ['screenPageViews'], ROW_LIMITS.pages),
    sources: ranked(
      days,
      ['sessionDefaultChannelGroup', 'sessionSourceMedium'],
      ['sessions', 'engagedSessions'],
      ROW_LIMITS.sources
    ),
    landings: ranked(days, ['landingPage'], ['sessions'], ROW_LIMITS.landings),
    // `click` is the event Analytics records for a link that leaves the site,
    // and for nothing else.
    outbound: {
      ...ranked(days, ['linkDomain'], ['eventCount'], ROW_LIMITS.outbound),
      dimensionFilter: {
        filter: { fieldName: 'eventName', stringFilter: { matchType: 'EXACT', value: 'click' } },
      },
    },
    // Every view with the address it was reached from. The host rides along so
    // "from this site" can be told apart from "from somewhere else" without
    // the site's domain being written into the code.
    transitions: ranked(
      days,
      ['pageReferrer', 'pagePath', 'hostName'],
      ['screenPageViews'],
      ROW_LIMITS.transitions
    ),
  };
}

export type AnalyticsReport = {
  days: PeriodDays;
  totals: { sessions: number; visitors: number; views: number; engagedSessions: number };
  /** Most viewed pages, language versions of one page counted together. */
  pages: Array<{ path: string; views: number; title?: string }>;
  channels: Array<{ channel: string; sessions: number }>;
  sources: Array<{ source: string; channel: string; sessions: number; engagedSessions: number }>;
  /** The first page of a visit. */
  landings: Array<{ path: string; sessions: number; title?: string }>;
  /** Movement from one kind of page to another inside the site. */
  transitions: Array<{ from: string; to: string; views: number }>;
  /** Estimated last pages of a visit, by kind of page. */
  exits: Array<{ page: string; views: number; exits: number }>;
  /** Clicks on links that lead off the site, by where they lead. */
  outbound: Array<{ domain: string; clicks: number }>;
  outboundClicks: number;
  /** A report was cut short at its row limit, so the exit estimate runs high. */
  partial: boolean;
};

const NOT_SET = '(not set)';

function toCount(value: string | undefined): number {
  const count = Number(value);
  return Number.isFinite(count) && count > 0 ? count : 0;
}

function rowsOf(response: RunReportResponse | undefined): Array<{ dims: string[]; metrics: number[] }> {
  return (response?.rows ?? []).map((row) => ({
    dims: (row.dimensionValues ?? []).map((cell) => cell.value ?? ''),
    metrics: (row.metricValues ?? []).map((cell) => toCount(cell.value)),
  }));
}

function isCutShort(response: RunReportResponse | undefined): boolean {
  return (response?.rowCount ?? 0) > (response?.rows?.length ?? 0);
}

function add(tally: Map<string, number>, key: string, amount: number): void {
  tally.set(key, (tally.get(key) ?? 0) + amount);
}

/** Largest first; equal counts fall back to the name so the order is stable. */
function largest<Row>(rows: Row[], count: (row: Row) => number, name: (row: Row) => string, keep: number): Row[] {
  return [...rows]
    .sort((a, b) => count(b) - count(a) || name(a).localeCompare(name(b)))
    .slice(0, keep);
}

/** A visitor-facing page of the site, or null for anything else. */
function visitorPage(raw: string | undefined): string | null {
  const path = normalizePath(raw);
  return path && !isAdminPath(path) ? path : null;
}

// Two names in one map key. No address or label contains a line break — the
// path normalizer refuses control characters — so it cannot collide.
const PAIR = '\n';

export function shapeReport(
  days: PeriodDays,
  responses: Partial<Record<ReportKey, RunReportResponse>>
): AnalyticsReport {
  const [sessions = 0, visitors = 0, views = 0, engagedSessions = 0] =
    rowsOf(responses.totals)[0]?.metrics ?? [];

  const viewsByPath = new Map<string, number>();
  const viewsByTitle = new Map<string, Map<string, number>>();
  for (const { dims, metrics } of rowsOf(responses.pages)) {
    const path = visitorPage(dims[0]);
    if (!path) continue;
    const pageViews = metrics[0] ?? 0;
    add(viewsByPath, path, pageViews);

    const title = (dims[1] ?? '').trim();
    if (!title || title === NOT_SET) continue;
    const titles = viewsByTitle.get(path) ?? new Map<string, number>();
    add(titles, title, pageViews);
    viewsByTitle.set(path, titles);
  }

  // One page is seen under several titles — one per language, and a new one
  // whenever the event is renamed. The one most views carried stands for it.
  const titleOf = (path: string): string | undefined => {
    const titles = [...(viewsByTitle.get(path) ?? [])];
    return largest(titles, ([, seen]) => seen, ([title]) => title, 1)[0]?.[0];
  };

  const sessionsByChannel = new Map<string, number>();
  const sources = rowsOf(responses.sources).map(({ dims, metrics }) => {
    const channel = dims[0] || NOT_SET;
    add(sessionsByChannel, channel, metrics[0] ?? 0);
    return {
      channel,
      source: dims[1] || NOT_SET,
      sessions: metrics[0] ?? 0,
      engagedSessions: metrics[1] ?? 0,
    };
  });

  const sessionsByLanding = new Map<string, number>();
  for (const { dims, metrics } of rowsOf(responses.landings)) {
    const path = visitorPage(dims[0]);
    if (path) add(sessionsByLanding, path, metrics[0] ?? 0);
  }

  // A view whose referrer is a page of this site is a step taken inside it.
  // Each one is counted twice over: as a move between two kinds of page, and
  // as proof that the page it came from was not where that visit ended.
  const onwardByPath = new Map<string, number>();
  const movesByPair = new Map<string, number>();
  for (const { dims, metrics } of rowsOf(responses.transitions)) {
    const count = metrics[0] ?? 0;
    const from = internalReferrerPath(dims[0], dims[2]);
    if (!count || !from || isAdminPath(from)) continue;
    add(onwardByPath, from, count);

    const to = visitorPage(dims[1]);
    // The same address again is a filter being toggled or a reload — a step,
    // but not one that goes anywhere.
    if (!to || to === from) continue;
    add(movesByPair, `${pageKind(from)}${PAIR}${pageKind(to)}`, count);
  }

  // Analytics' reporting API has no "exits" figure, so it is worked out: a
  // view that no later view names as its referrer was the last of its visit.
  // It is an estimate — a visitor who returns after a long pause and clicks on
  // is counted as never having left — and it is labelled as one on the page.
  const leavingByKind = new Map<string, { views: number; exits: number }>();
  for (const [path, pageViews] of viewsByPath) {
    const kind = pageKind(path);
    const entry = leavingByKind.get(kind) ?? { views: 0, exits: 0 };
    entry.views += pageViews;
    entry.exits += Math.max(0, pageViews - (onwardByPath.get(path) ?? 0));
    leavingByKind.set(kind, entry);
  }

  const outbound = rowsOf(responses.outbound)
    .map(({ dims, metrics }) => ({ domain: dims[0], clicks: metrics[0] ?? 0 }))
    .filter((row) => row.domain && row.domain !== NOT_SET && row.clicks > 0);

  return {
    days,
    totals: { sessions, visitors, views, engagedSessions },
    pages: largest(
      [...viewsByPath].map(([path, pageViews]) => ({ path, views: pageViews, title: titleOf(path) })),
      (row) => row.views,
      (row) => row.path,
      25
    ),
    channels: largest(
      [...sessionsByChannel].map(([channel, count]) => ({ channel, sessions: count })),
      (row) => row.sessions,
      (row) => row.channel,
      10
    ).filter((row) => row.sessions > 0),
    sources: largest(sources, (row) => row.sessions, (row) => row.source, 15).filter(
      (row) => row.sessions > 0
    ),
    landings: largest(
      [...sessionsByLanding].map(([path, count]) => ({ path, sessions: count, title: titleOf(path) })),
      (row) => row.sessions,
      (row) => row.path,
      15
    ),
    transitions: largest(
      [...movesByPair].map(([pair, count]) => {
        const [from, to] = pair.split(PAIR);
        return { from, to, views: count };
      }),
      (row) => row.views,
      (row) => `${row.from}${PAIR}${row.to}`,
      20
    ),
    exits: largest(
      [...leavingByKind].map(([page, entry]) => ({ page, ...entry })),
      (row) => row.exits,
      (row) => row.page,
      12
    ).filter((row) => row.exits > 0),
    outbound: largest(outbound, (row) => row.clicks, (row) => row.domain, 15),
    outboundClicks: outbound.reduce((sum, row) => sum + row.clicks, 0),
    partial: isCutShort(responses.pages) || isCutShort(responses.transitions),
  };
}
