'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';

// The scrape triggers on /admin/sources: "Scan sources" in the header runs
// every active venue, and each table row carries a "Scan" for that one venue.
// Both hit POST /api/admin/sources/scan, which upserts what the source lists —
// events already on the site are refreshed, missing ones are added.

type ScanResult = {
  theater: string;
  ok: boolean;
  found: number;
  upserted: number;
  created: number;
  skippedLinkless: number;
  error?: string;
};

type ScanResponse = {
  totals: { sources: number; found: number; upserted: number; created: number; failed: number };
  results: ScanResult[];
};

type Outcome = { tone: 'ok' | 'warn'; text: string };

async function runScan(slug?: string): Promise<ScanResponse> {
  const res = await fetch('/api/admin/sources/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(slug ? { slug } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'The scan could not be started.');
  return data as ScanResponse;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "Scan sources" — every active venue in one pass. Takes minutes. */
export function ScanAllSourcesButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function scan() {
    setBusy(true);
    setOutcome(null);
    try {
      const { totals } = await runScan();
      const failed =
        totals.failed > 0 ? `, ${plural(totals.failed, 'source', 'sources')} failed` : '';
      setOutcome({
        tone: totals.failed > 0 ? 'warn' : 'ok',
        text:
          `Scanned ${plural(totals.sources, 'source', 'sources')}: ` +
          `${plural(totals.found, 'event', 'events')} found, ` +
          `${plural(totals.created, 'new event', 'new events')} added, ` +
          `${totals.upserted} written${failed}.`,
      });
      router.refresh();
    } catch (err) {
      setOutcome({
        tone: 'warn',
        text: err instanceof Error ? err.message : 'The scan could not be started.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button variant="secondary" disabled={busy} onClick={scan}>
        {busy ? 'Scanning all sources…' : 'Scan sources'}
      </Button>
      {busy && (
        <p className="text-xs text-muted">
          A full pass reads every venue and takes a few minutes. Leave this page open.
        </p>
      )}
      {outcome && !busy && (
        <p className={`text-sm ${outcome.tone === 'ok' ? 'text-success' : 'text-amber-600'}`}>
          {outcome.text}
        </p>
      )}
    </div>
  );
}

/** Per-row "Scan": re-reads one venue and adds the events the site is missing. */
export function ScanSourceButton({ slug }: { slug: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function scan() {
    setBusy(true);
    setOutcome(null);
    try {
      const { results } = await runScan(slug);
      const result = results[0];
      if (!result || !result.ok) {
        setOutcome({ tone: 'warn', text: result?.error?.slice(0, 200) ?? 'The scrape failed.' });
      } else {
        const skipped =
          result.skippedLinkless > 0 ? `, ${result.skippedLinkless} skipped (no event link)` : '';
        setOutcome({
          tone: result.found > 0 ? 'ok' : 'warn',
          text:
            result.found === 0
              ? 'Nothing to read on that page — it may need a bespoke adapter.'
              : `${plural(result.found, 'event', 'events')} found, ${result.created} new${skipped}.`,
        });
      }
      router.refresh();
    } catch (err) {
      setOutcome({
        tone: 'warn',
        text: err instanceof Error ? err.message : 'The scan could not be started.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <Button variant="secondary" size="sm" disabled={busy} onClick={scan}>
        {busy ? 'Scanning…' : 'Scan'}
      </Button>
      {outcome && !busy && (
        <p
          className={`max-w-[14rem] text-xs ${
            outcome.tone === 'ok' ? 'text-success' : 'text-amber-600'
          }`}
        >
          {outcome.text}
        </p>
      )}
    </div>
  );
}
