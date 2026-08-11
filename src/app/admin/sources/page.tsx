import { Card } from '@/components/ui';
import { AddSourceForm } from '@/components/admin/AddSourceForm';
import { formatDateTime } from '@/lib/format';
import { getHiddenShowCounts, getSourceHealth, isProblem, type SourceStatus } from '@/lib/data/sourceHealth';
import { getDictionary, type Dictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

const STATUS_STYLE: Record<SourceStatus, string> = {
  ok: 'bg-success/15 text-success',
  empty: 'bg-amber-500/15 text-amber-600',
  stale: 'bg-amber-500/15 text-amber-600',
  failing: 'bg-coral/15 text-coral',
  never: 'bg-ink/10 text-muted',
};

function statusLabels(t: Dictionary['admin']['sources']): Record<SourceStatus, string> {
  return {
    ok: t.statusOk,
    empty: t.statusEmpty,
    stale: t.statusStale,
    failing: t.statusFailing,
    never: t.statusNever,
  };
}

export default async function AdminSourcesPage() {
  const locale = getLocale();
  const t = getDictionary(locale).admin.sources;
  const statusLabel = statusLabels(t);
  const report = await getSourceHealth();
  const hidden = await getHiddenShowCounts(report.generatedAt);
  // Problems first, then the busiest sources.
  const sources = [...report.sources].sort((a, b) => {
    const byProblem = Number(isProblem(b.status)) - Number(isProblem(a.status));
    return byProblem !== 0 ? byProblem : b.listable - a.listable;
  });

  const stats = [
    { label: t.statSources, value: report.totals.sources },
    { label: t.statHealthy, value: report.totals.ok },
    { label: t.statProblems, value: report.totals.problems },
    { label: t.statListed, value: hidden.listable },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t.title}</h1>
          <p className="mt-1 text-sm text-muted">
            {fill(t.intro, {
              date: formatDateTime(report.generatedAt, locale),
              hours: report.staleHours,
            })}
          </p>
        </div>
        <AddSourceForm copy={t} />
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
          {fill(t.hidden, { noLink: hidden.missingSourceUrl, past: hidden.past })}
        </Card>
      )}

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[46rem] text-sm">
          <thead className="border-b border-ink/10 text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 font-semibold">{t.colSource}</th>
              <th className="px-4 py-3 font-semibold">{t.colStatus}</th>
              <th className="px-4 py-3 font-semibold">{t.colLastScrape}</th>
              <th className="px-4 py-3 text-right font-semibold">{t.colListed}</th>
              <th className="px-4 py-3 text-right font-semibold">{t.colNoLink}</th>
              <th className="px-4 py-3 text-right font-semibold">{t.colUnseen}</th>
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
                    {statusLabel[s.status]}
                  </span>
                </td>
                <td className="px-4 py-3 text-muted">
                  {s.lastScrapedAt ? formatDateTime(s.lastScrapedAt, locale) : '—'}
                </td>
                <td className="px-4 py-3 text-right font-semibold text-ink">{s.listable}</td>
                <td className="px-4 py-3 text-right text-muted">{s.missingSourceUrl || '—'}</td>
                <td className="px-4 py-3 text-right text-muted">{s.unseen || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
