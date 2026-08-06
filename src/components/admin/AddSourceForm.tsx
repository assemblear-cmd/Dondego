'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Card, Field, Input } from '@/components/ui';
import { LOCATION_CATEGORIES } from '@/lib/taxonomy';

// "Add source" on /admin/sources: paste the link to a venue (theater, concert
// hall, cultural centre…) or to its events listing and the source is stored for
// the scraper. The API probes the page first and reports how many schema.org
// events the generic adapter can already see there.

type Result = { tone: 'ok' | 'warn'; text: string };

export function AddSourceForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Santiago');
  const [categories, setCategories] = useState<string[]>(['teatro']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canForce, setCanForce] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  function toggleCategory(category: string) {
    setCategories((current) =>
      current.includes(category) ? current.filter((c) => c !== category) : [...current, category]
    );
  }

  async function submit(force: boolean) {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch('/api/admin/sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, name, city, categories, force }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCanForce(Boolean(data.canForce));
        throw new Error(data.error ?? 'Could not add the source.');
      }
      const events: number = data.probe?.events ?? 0;
      setResult({
        tone: events > 0 ? 'ok' : 'warn',
        text:
          events > 0
            ? `Added "${data.source.name}" — the page already lists ${events} event(s) the scraper can read. The daily run picks it up next.`
            : `Added "${data.source.name}", but the page carries no schema.org event data, so it will list nothing until an adapter is written for it.`,
      });
      setUrl('');
      setName('');
      setCategories(['teatro']);
      setCanForce(false);
      // Collapse back to the button so the result line and the refreshed table
      // are what the admin sees next.
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the source.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="space-y-2">
        <Button onClick={() => setOpen(true)}>Add source</Button>
        {result && (
          <p className={`text-sm ${result.tone === 'ok' ? 'text-success' : 'text-amber-600'}`}>
            {result.text}
          </p>
        )}
      </div>
    );
  }

  return (
    // w-full makes the open form wrap onto its own line under the page header.
    <Card className="w-full space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink">Add source</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Link to the venue or, better, to the page that lists its events. The daily scrape reads
            schema.org markup from that page; a bespoke adapter can be written later without
            re-adding the source.
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Close
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Link" hint="e.g. https://teatro.cl/cartelera">
          <Input
            type="url"
            inputMode="url"
            placeholder="https://teatro.cl/cartelera"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </Field>
        <Field label="Name (optional)" hint="Left blank, it is taken from the page title.">
          <Input
            placeholder="Teatro Ejemplo"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="City">
          <Input value={city} onChange={(e) => setCity(e.target.value)} />
        </Field>
      </div>

      <fieldset>
        <legend className="text-sm font-semibold text-ink">Venue categories</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {LOCATION_CATEGORIES.map((category) => {
            const active = categories.includes(category);
            return (
              <button
                key={category}
                type="button"
                aria-pressed={active}
                onClick={() => toggleCategory(category)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? 'border-coral bg-coral/10 text-coral'
                    : 'border-ink/15 text-muted hover:border-ink/30'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="text-sm text-coral">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy || url.trim() === ''} onClick={() => submit(false)}>
          {busy ? 'Checking the page…' : 'Add source'}
        </Button>
        {canForce && (
          <Button variant="secondary" disabled={busy} onClick={() => submit(true)}>
            Add anyway
          </Button>
        )}
      </div>
    </Card>
  );
}
