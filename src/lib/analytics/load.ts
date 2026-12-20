import { unstable_cache } from 'next/cache';
import { Ga4Error, readGa4Setup, runReports } from './ga4';
import {
  REPORT_KEYS,
  buildReportRequests,
  shapeReport,
  type AnalyticsReport,
  type PeriodDays,
  type ReportKey,
  type RunReportResponse,
} from './report';

/**
 * How long a report is kept before Analytics is asked again. Analytics itself
 * takes hours to settle a day's figures, so ten minutes loses nothing — and
 * flipping between periods and back does not cost a round trip to Google each
 * time.
 */
export const ANALYTICS_REVALIDATE_SECONDS = 600;

export type AnalyticsResult =
  | { state: 'ready'; propertyId: string; report: AnalyticsReport }
  /** Analytics has not been connected: these variables are not set. */
  | { state: 'unset'; missing: string[] }
  /** It was connected with values that cannot work. */
  | { state: 'invalid'; problem: string }
  /** It is connected, and Google refused or did not answer. */
  | { state: 'failed'; problem: string };

// The property ID is an argument only so that it is part of the cache key: a
// site pointed at a different property must never be shown the old one's
// numbers. The key file is deliberately not an argument — it is read again
// inside, so the secret is never hashed into a key or stored beside a result.
async function fetchReport(_propertyId: string, days: PeriodDays): Promise<AnalyticsReport> {
  const setup = readGa4Setup();
  if (setup.state !== 'ready') throw new Ga4Error('Google Analytics is not connected.');

  const requests = buildReportRequests(days);
  const answers = await runReports(
    setup.config,
    REPORT_KEYS.map((key) => requests[key])
  );

  return shapeReport(
    days,
    Object.fromEntries(REPORT_KEYS.map((key, index) => [key, answers[index]])) as Record<
      ReportKey,
      RunReportResponse
    >
  );
}

// A thrown error is not stored, so a refusal from Google is retried on the
// next view instead of being served for ten minutes.
const cachedReport = unstable_cache(fetchReport, ['admin-analytics-report'], {
  revalidate: ANALYTICS_REVALIDATE_SECONDS,
});

/** The report for the admin page, or the reason there is none to show. */
export async function loadAnalytics(days: PeriodDays): Promise<AnalyticsResult> {
  const setup = readGa4Setup();
  if (setup.state !== 'ready') return setup;

  try {
    return {
      state: 'ready',
      propertyId: setup.config.propertyId,
      report: await cachedReport(setup.config.propertyId, days),
    };
  } catch (error) {
    const expected = error instanceof Ga4Error;
    const problem = expected ? error.message : 'Something went wrong while reading Google Analytics.';
    // The name and message only: enough to find the cause in the platform log,
    // and nothing that could carry the key or a token with it.
    console.error(
      '[analytics] report failed:',
      expected ? problem : error instanceof Error ? `${error.name}: ${error.message}` : typeof error
    );
    return { state: 'failed', problem };
  }
}
