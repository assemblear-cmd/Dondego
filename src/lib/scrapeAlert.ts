import { getSourceHealth, isProblem, type SourceHealth } from '@/lib/data/sourceHealth';

// Alerting for the daily scrape. Sources fail quietly — a venue changes its
// markup and its shows simply stop arriving — so every run ends by reporting
// which ones need attention instead of only counting what worked.
//
// Delivery is a structured error line in the platform log (Vercel surfaces
// those), plus an optional POST to SCRAPE_ALERT_WEBHOOK. The webhook body is
// Slack-shaped (`text`) and also carries the full payload, so a Slack incoming
// webhook works with no extra glue and anything else can read `sources`.

export type ScrapeAlert = {
  raisedAt: string;
  problems: SourceHealth[];
  summary: string;
};

export function buildAlertSummary(problems: SourceHealth[], total: number): string {
  if (problems.length === 0) return `DondeGO scrape: all ${total} sources healthy.`;

  const byStatus = new Map<string, string[]>();
  for (const p of problems) {
    byStatus.set(p.status, [...(byStatus.get(p.status) ?? []), p.slug]);
  }
  const parts = [...byStatus.entries()].map(([status, slugs]) => `${status}: ${slugs.join(', ')}`);

  return `DondeGO scrape: ${problems.length}/${total} sources need attention — ${parts.join(' · ')}`;
}

async function postWebhook(url: string, alert: ScrapeAlert): Promise<void> {
  await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: alert.summary, ...alert }),
    signal: AbortSignal.timeout(10000),
  });
}

/**
 * Reports source health after a scrape run. Never throws: an alerting failure
 * must not turn a successful scrape into a failed cron run.
 */
export async function raiseScrapeAlert(now = new Date()): Promise<ScrapeAlert> {
  const report = await getSourceHealth({ now });
  const problems = report.sources.filter((s) => isProblem(s.status));
  const alert: ScrapeAlert = {
    raisedAt: report.generatedAt.toISOString(),
    problems,
    summary: buildAlertSummary(problems, report.totals.sources),
  };

  for (const p of problems) {
    console.error(
      `[scrape-alert] ${p.status} ${p.slug} — listable ${p.listable}` +
        `${p.lastScrapedAt ? `, last scraped ${p.lastScrapedAt.toISOString()}` : ''}` +
        `${p.lastError ? `, error: ${p.lastError.slice(0, 200)}` : ''}`
    );
  }

  const webhook = process.env.SCRAPE_ALERT_WEBHOOK;
  if (webhook && problems.length > 0) {
    try {
      await postWebhook(webhook, alert);
    } catch (e) {
      console.error(`[scrape-alert] webhook delivery failed: ${e instanceof Error ? e.message : e}`);
    }
  }

  return alert;
}
