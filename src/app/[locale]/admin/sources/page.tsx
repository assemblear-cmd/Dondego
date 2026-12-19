import { Card } from '@/components/ui';
import { AddSourceForm } from '@/components/admin/AddSourceForm';
import { ScanAllSourcesButton, ScanSourceButton } from '@/components/admin/ScanSourcesButton';
import { formatDateTime } from '@/lib/format';
import { getHiddenShowCounts, getSourceHealth, isProblem, type SourceStatus } from '@/lib/data/sourceHealth';
import { requireAdminPage } from '@/lib/admin/guard';

export const dynamic = 'force-dynamic';

const STATUS_STYLE: Record<SourceStatus, string> = {
  ok: 'bg-success/15 text-success',
  empty: 'bg-amber-500/15 text-amber-600',
  stale: 'bg-amber-500/15 text-amber-600',
  failing: 'bg-coral/15 text-coral',
  never: 'bg-ink/10 text-muted',
};

const STATUS_LABEL: Record<SourceStatus, string> = {
  ok: 'OK',
  empty: 'No events',
  stale: 'Stale',
  failing: 'Failing',
  never: 'Never scraped',
};

export default async function AdminSourcesPage() {
  await requireAdminPage();

  const report = await getSourceHealth();
  const hidden = await getHiddenShowCounts(report.generatedAt);
  // Problems first, then the busiest sources.
  const sources = [...report.sources].sort((a, b) => {
    const byProblem = Number(isProblem(b.status)) - Number(isProblem(a.status));
    return byProblem !== 0 ? byProblem : b.listable - a.listable;
  });

  const stats = [
    { label: 'Sources', value: report.totals.sources },
    { label: 'Healthy', value: report.totals.ok },
    { label: 'Need attention', value: report.totals.problems },
    { label: 'Shows listed', value: hidden.listable },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* flex-1 lets the heading absorb the free space so the two actions sit
            together on the right; the open Add-source form still wraps below. */}
        <div className="min-w-[18rem] flex-1">
          <h1 className="text-2xl font-bold text-ink">Sources</h1>
          <p className="mt-1 text-sm text-muted">
            Scrape health per venue, {formatDateTime(report.generatedAt)}. A source counts as stale
            after {report.staleHours}h without a successful run; the scrape cron runs daily at 06:00 UTC.
          </p>
        </div>
        <ScanAllSourcesButton />
        <AddSourceForm />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="p-4">
            <p className="text-sm text-muted">{s.label}</p>
            <p className="mt-1 text-2xl font-bold text-ink">{s.value}</p>
          </Card>
        ))}
      </div>

      {(hidden.missingSourceUrl > 0 || hidden.past > 0) && (
        <Card className="p-4 text-sm text-body">
          Hidden from the site right now: <strong>{hidden.missingSourceUrl}</strong> live show(s) with
          no source link and <strong>{hidden.past}</strong> already past. The cleanup cron deletes past
          shows and retires the ones a successful scrape stopped returning.
        </Card>
      )}

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[52rem] text-sm">
          <thead className="border-b border-ink/10 text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 font-semibold">Source</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Last scrape</th>
              <th className="px-4 py-3 text-right font-semibold">Listed</th>
              <th className="px-4 py-3 text-right font-semibold">No link</th>
              <th className="px-4 py-3 text-right font-semibold">Unseen</th>
              <th className="px-4 py-3 text-right font-semibold">Scan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink/5">
            {sources.map((s) => (
              <tr key={s.slug} className="align-top">
                <td className="px-4 py-3">
                  <p className="font-semibold text-ink">{s.name}</p>
                  <p className="text-xs text-muted">
                    {s.slug} · {s.adapter ?? 'generic'}
                  </p>
                  {s.lastError && (
                    <p className="mt-1 max-w-md text-xs text-coral">{s.lastError.slice(0, 200)}</p>
                  )}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[s.status]}`}
                  >
                    {STATUS_LABEL[s.status]}
                  </span>
                </td>
                <td className="px-4 py-3 text-muted">
                  {s.lastScrapedAt ? formatDateTime(s.lastScrapedAt) : '—'}
                </td>
                <td className="px-4 py-3 text-right font-semibold text-ink">{s.listable}</td>
                <td className="px-4 py-3 text-right text-muted">{s.missingSourceUrl || '—'}</td>
                <td className="px-4 py-3 text-right text-muted">{s.unseen || '—'}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-col items-end">
                    <ScanSourceButton slug={s.slug} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
