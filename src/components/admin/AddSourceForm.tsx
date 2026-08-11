'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Card, Field, Input } from '@/components/ui';
import type { Dictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { LOCATION_CATEGORIES } from '@/lib/taxonomy';

// "Add source" on /admin/sources: paste the link to a venue (theater, concert
// hall, cultural centre…) or to its events listing and the source is stored for
// the scraper. The API probes the page first and reports how many schema.org
// events the generic adapter can already see there.

type Result = { tone: 'ok' | 'warn'; text: string };

export function AddSourceForm({ copy: t }: { copy: Dictionary['admin']['sources'] }) {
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
        throw new Error(data.error ?? t.addFailed);
      }
      const events: number = data.probe?.events ?? 0;
      setResult({
        tone: events > 0 ? 'ok' : 'warn',
        text: fill(events > 0 ? t.addedWithEvents : t.addedWithoutEvents, {
          name: data.source.name,
          count: events,
        }),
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
      setError(err instanceof Error ? err.message : t.addFailed);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="space-y-2">
        <Button onClick={() => setOpen(true)}>{t.addTitle}</Button>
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
          <h2 className="text-lg font-bold text-ink">{t.addTitle}</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">{t.addIntro}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          {t.close}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.link} hint={t.linkHint}>
          <Input
            type="url"
            inputMode="url"
            placeholder="https://teatro.cl/cartelera"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </Field>
        <Field label={t.name} hint={t.nameHint}>
          <Input
            placeholder={t.namePlaceholder}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label={t.city}>
          <Input value={city} onChange={(e) => setCity(e.target.value)} />
        </Field>
      </div>

      <fieldset>
        <legend className="text-sm font-semibold text-ink">{t.venueCategories}</legend>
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
          {busy ? t.checking : t.addTitle}
        </Button>
        {canForce && (
          <Button variant="secondary" disabled={busy} onClick={() => submit(true)}>
            {t.addAnyway}
          </Button>
        )}
      </div>
    </Card>
  );
}
