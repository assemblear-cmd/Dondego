import Link from 'next/link';
import type { ReactNode } from 'react';
import { Card, scrollStrip, scrollStripItem } from '@/components/ui';
import { requireAdminPage } from '@/lib/admin/guard';
import { GA4_KEY_VAR, GA4_PROPERTY_ID_VAR } from '@/lib/analytics/ga4';
import { loadAnalytics } from '@/lib/analytics/load';
import { PERIODS, parsePeriod, type AnalyticsReport } from '@/lib/analytics/report';

export const dynamic = 'force-dynamic';

// What visitors do on the site, read from Google Analytics.
//
// The site collects nothing of its own for this: every page view already goes
// to Analytics through the tag manager in the root layout, and this page only
// asks for it back. That is deliberate — a collector of our own would run a
// server function on every single page view, and server time is the budget
// that took the site offline once already.

const count = new Intl.NumberFormat('en-US');

function share(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—';
}

type RankedRow = {
  key: string;
  name: ReactNode;
  /** A few words after the name, on the same line. */
  note?: string;
  /** A line of its own under the name: what an address alone does not say. */
  detail?: string;
  value: number;
};

/**
 * Names ranked by one number: the name, the figure, and under them a bar that
 * makes the figures comparable at a glance.
 *
 * Every row prints its number, so the bars add nothing a reader of the text is
 * missing — they are hidden from a screen reader, which hears a plain ordered
 * list. One colour for every bar: there is a single measure here, and length
 * already says how much.
 */
function RankedList({
  head,
  rows,
  empty,
}: {
  head: [name: string, value: string];
  rows: RankedRow[];
  empty: string;
}) {
  if (rows.length === 0) {
    return <Card className="p-6 text-center text-sm text-muted">{empty}</Card>;
  }

  const longest = Math.max(...rows.map((row) => row.value));

  return (
    <Card className="p-0">
      <div className="flex justify-between gap-3 border-b border-black/5 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted dark:border-white/10">
        <span>{head[0]}</span>
        <span>{head[1]}</span>
      </div>
      <ol className="divide-y divide-black/5 dark:divide-white/10">
        {rows.map((row) => (
          <li key={row.key} className="space-y-1.5 px-4 py-2.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 break-words text-ink">
                {row.name}
                {row.note ? <span className="text-muted"> · {row.note}</span> : null}
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-ink">
                {count.format(row.value)}
              </span>
            </div>
            {row.detail ? <p className="truncate text-xs text-muted">{row.detail}</p> : null}
            <div aria-hidden className="h-2">
              <div
                className="h-full min-w-[2px] rounded-r bg-coral"
                style={{ width: `${(row.value / longest) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

// The sections are poured into two columns on a wide screen, and each one has
// to arrive whole: a heading in one column with its list in the next reads as
// two things. A fixed grid was the other way to do it, and it left a hole
// wherever one list ran longer than its neighbour.
function Section({ title, hint, children }: { title: string; hint: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-6 break-inside-avoid space-y-2">
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      <p className="text-sm text-muted">{hint}</p>
      {children}
    </section>
  );
}

/**
 * A page of the site, opening in a new tab.
 *
 * A plain anchor on purpose. `next/link` prefetches what it points at, and a
 * list of forty of these would have the server render forty pages for an admin
 * who only wanted to read the numbers.
 */
function PagePath({ path }: { path: string }) {
  return (
    <a href={path} target="_blank" rel="noopener noreferrer" className="text-ink no-underline hover:underline">
      {path}
    </a>
  );
}

function Setup({ missing }: { missing: string[] }) {
  return (
    <Card className="space-y-4 p-5 sm:p-6">
      <h2 className="text-lg font-bold text-ink">Connect Google Analytics</h2>
      <p className="text-sm text-body">
        The site already sends every visit to Google Analytics. To show those numbers here, this
        page needs read-only access to them. It is set up once:
      </p>
      <ol className="list-decimal space-y-2 pl-5 text-sm text-body">
        <li>
          In Google Cloud Console, pick or create a project and enable the{' '}
          <strong>Google Analytics Data API</strong>.
        </li>
        <li>
          Under IAM &amp; Admin → Service accounts, create a service account, then add a key of
          type JSON to it. A file downloads.
        </li>
        <li>
          In Google Analytics, under Admin → Property access management, add the service
          account&apos;s email address with the <strong>Viewer</strong> role.
        </li>
        <li>
          In the hosting settings, add two environment variables and redeploy:{' '}
          <code>{GA4_PROPERTY_ID_VAR}</code> — the number under Admin → Property details — and{' '}
          <code>{GA4_KEY_VAR}</code> — the whole contents of the downloaded file.
        </li>
      </ol>
      <p className="text-sm text-muted">Not set yet: {missing.join(', ')}.</p>
    </Card>
  );
}

function Problem({ title, problem, children }: { title: string; problem: string; children?: ReactNode }) {
  return (
    <Card className="space-y-2 border border-red-300 p-5 dark:border-red-800">
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      <p className="break-words text-sm text-body">{problem}</p>
      {children}
    </Card>
  );
}

function Report({ report, propertyId }: { report: AnalyticsReport; propertyId: string }) {
  const { totals } = report;

  if (totals.views === 0 && report.pages.length === 0) {
    return (
      <Card className="p-8 text-center text-muted">
        Google Analytics has no visits recorded for this period.
      </Card>
    );
  }

  const tiles = [
    { label: 'Visits', value: count.format(totals.sessions) },
    { label: 'Visitors', value: count.format(totals.visitors) },
    { label: 'Page views', value: count.format(totals.views) },
    {
      label: 'Engaged visits',
      value: share(totals.engagedSessions, totals.sessions),
      note: 'longer than 10 seconds, or more than one page',
    },
  ];

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => (
          <Card key={tile.label} className="p-4">
            <p className="text-xs text-muted">{tile.label}</p>
            <p className="text-2xl font-bold text-ink">{tile.value}</p>
            {tile.note ? <p className="text-xs text-muted">{tile.note}</p> : null}
          </Card>
        ))}
      </div>

      {report.partial ? (
        <p className="text-sm text-amber-600">
          This period holds more rows than one request returns, so the long tail is missing and the
          estimate of where visits end runs high.
        </p>
      ) : null}

      <div className="gap-6 lg:columns-2">
        <Section
          title="Most visited pages"
          hint="Views of each page, with the title it was seen under. Language versions of one page are counted together, and the admin console is left out."
        >
          <RankedList
            head={['Page', 'Views']}
            empty="No page views in this period."
            rows={report.pages.map((row) => ({
              key: row.path,
              name: <PagePath path={row.path} />,
              note: share(row.views, totals.views),
              detail: row.title,
              value: row.views,
            }))}
          />
        </Section>

        <Section title="How visitors arrive" hint="Visits by the kind of place they came from.">
          <RankedList
            head={['Channel', 'Visits']}
            empty="No visits in this period."
            rows={report.channels.map((row) => ({
              key: row.channel,
              name: row.channel,
              note: share(row.sessions, totals.sessions),
              value: row.sessions,
            }))}
          />
        </Section>

        <Section
          title="Exact sources"
          hint="The same visits by where exactly they came from, named the way Analytics names them: source / medium."
        >
          <RankedList
            head={['Source', 'Visits']}
            empty="No visits in this period."
            rows={report.sources.map((row) => ({
              key: `${row.channel}|${row.source}`,
              name: row.source,
              note: `${share(row.engagedSessions, row.sessions)} engaged`,
              value: row.sessions,
            }))}
          />
        </Section>

        <Section title="First page of a visit" hint="The page a visit starts on.">
          <RankedList
            head={['Page', 'Visits']}
            empty="No visits in this period."
            rows={report.landings.map((row) => ({
              key: row.path,
              name: <PagePath path={row.path} />,
              detail: row.title,
              value: row.sessions,
            }))}
          />
        </Section>

        <Section
          title="Where they go next"
          hint="Steps from one page to another inside the site. Pages of one kind — every event, every calendar day — are counted as one, and a reload or a filter change on the same page is not a step."
        >
          <RankedList
            head={['From → to', 'Views']}
            empty="No movement between pages in this period."
            rows={report.transitions.map((row) => ({
              key: `${row.from}|${row.to}`,
              name: (
                <>
                  {row.from} <span className="text-muted">→</span> {row.to}
                </>
              ),
              value: row.views,
            }))}
          />
        </Section>

        <Section
          title="Where visits end"
          hint="An estimate. Analytics does not report exits here, so a view is taken as the last of its visit when no later view was reached from it."
        >
          <RankedList
            head={['Last page', 'Visits ended']}
            empty="Nothing to estimate from in this period."
            rows={report.exits.map((row) => ({
              key: row.page,
              name: row.page,
              note: `${share(row.exits, row.views)} of ${count.format(row.views)} views`,
              value: row.exits,
            }))}
          />
        </Section>

        <Section
          title="Links that lead off the site"
          hint={`${count.format(report.outboundClicks)} clicks on links to other sites, by where they lead.`}
        >
          <RankedList
            head={['Site', 'Clicks']}
            empty="No clicks on outside links in this period."
            rows={report.outbound.map((row) => ({
              key: row.domain,
              name: row.domain,
              value: row.clicks,
            }))}
          />
        </Section>
      </div>

      <p className="text-sm text-muted">
        For anything this page does not show,{' '}
        <a
          href={`https://analytics.google.com/analytics/web/#/p${propertyId}/reports/intelligenthome`}
          target="_blank"
          rel="noopener noreferrer"
        >
          open Google Analytics
        </a>
        .
      </p>
    </>
  );
}

export default async function AdminAnalyticsPage(props: {
  searchParams: Promise<{ days?: string | string[] }>;
}) {
  await requireAdminPage();

  const searchParams = await props.searchParams;
  const days = parsePeriod(searchParams.days);
  const result = await loadAnalytics(days);

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-ink">Visitor analytics</h1>
        <p className="text-sm text-muted">
          Which pages are visited, how visitors arrive, where they go next and how they leave —
          as recorded by Google Analytics. Whole days only, through yesterday; refreshed every ten
          minutes.
        </p>
      </div>

      {result.state === 'unset' ? <Setup missing={result.missing} /> : null}

      {result.state === 'invalid' ? (
        <Problem title="Google Analytics is connected with a value that cannot work" problem={result.problem} />
      ) : null}

      {result.state === 'ready' || result.state === 'failed' ? (
        <div className={scrollStrip}>
          {PERIODS.map((period) => (
            <Link
              key={period}
              href={`/admin/analytics?days=${period}`}
              // Each period is its own round trip to Google; none is fetched
              // until it is asked for.
              prefetch={false}
              aria-current={period === days ? 'page' : undefined}
              className={`${scrollStripItem} rounded px-3 py-2 text-sm font-semibold no-underline sm:py-1.5 ${
                period === days
                  ? 'bg-coral text-white'
                  : 'border border-black/10 text-body hover:border-coral dark:border-white/15'
              }`}
            >
              Last {period} days
            </Link>
          ))}
        </div>
      ) : null}

      {result.state === 'failed' ? (
        <Problem title="Google Analytics did not answer" problem={result.problem}>
          <p className="text-sm text-muted">
            If Google says the API is disabled or permission is denied: enable the Google Analytics
            Data API in the service account&apos;s project, and check that its email address is
            listed under Admin → Property access management as a Viewer.
          </p>
        </Problem>
      ) : null}

      {result.state === 'ready' ? <Report report={result.report} propertyId={result.propertyId} /> : null}
    </div>
  );
}
