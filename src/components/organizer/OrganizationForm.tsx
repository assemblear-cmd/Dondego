'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Disclosure, Field, Input, Textarea } from '@/components/ui';
import { CoverImageUploader } from '@/components/events/CoverImageUploader';
import type { Locale } from '@/i18n/config';
import { getOrganizerCopy } from '@/i18n/organizer';

// Create-or-edit form for the organizer's own organization page. The same
// fields serve both: POST when there is no page yet, PATCH once there is.

export type OrganizationFormValues = {
  name: string;
  description: string;
  city: string;
  website: string;
  contactEmail: string;
  contactPhone: string;
  logoUrl: string;
  coverImage: string;
};

const EMPTY: OrganizationFormValues = {
  name: '',
  description: '',
  city: '',
  website: '',
  contactEmail: '',
  contactPhone: '',
  logoUrl: '',
  coverImage: '',
};

export function OrganizationForm({
  initial,
  locale,
}: {
  initial: OrganizationFormValues | null;
  locale: Locale;
}) {
  const router = useRouter();
  const t = getOrganizerCopy(locale).organization;
  const isNew = initial === null;

  const [values, setValues] = useState<OrganizationFormValues>(initial ?? EMPTY);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function set<K extends keyof OrganizationFormValues>(key: K, value: OrganizationFormValues[K]) {
    setSaved(false);
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/organizer/organization', {
        method: isNew ? 'POST' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.saveFailed);
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.saveFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label={t.name}>
        <Input
          value={values.name}
          onChange={(event) => set('name', event.target.value)}
          placeholder={t.namePlaceholder}
          minLength={2}
          maxLength={120}
          required
        />
      </Field>

      <Field label={t.description}>
        <Textarea
          value={values.description}
          onChange={(event) => set('description', event.target.value)}
          placeholder={t.descriptionPlaceholder}
          rows={4}
          maxLength={2000}
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.city}>
          <Input
            value={values.city}
            onChange={(event) => set('city', event.target.value)}
            maxLength={120}
          />
        </Field>
        <Field label={t.website}>
          <Input
            type="url"
            value={values.website}
            onChange={(event) => set('website', event.target.value)}
            placeholder="https://"
            maxLength={300}
          />
        </Field>
        <Field label={t.contactEmail}>
          <Input
            type="email"
            value={values.contactEmail}
            onChange={(event) => set('contactEmail', event.target.value)}
          />
        </Field>
        <Field label={t.contactPhone}>
          <Input
            type="tel"
            value={values.contactPhone}
            onChange={(event) => set('contactPhone', event.target.value)}
            maxLength={40}
          />
        </Field>
      </div>

      {/* Both images are optional and collapsed by default: a page is worth
          publishing before anyone has artwork ready. */}
      <Disclosure title={t.logoUrl} defaultOpen={Boolean(values.logoUrl)}>
        <p className="mb-3 text-sm text-muted">{t.logoHint}</p>
        <CoverImageUploader
          value={values.logoUrl}
          onChange={(value) => set('logoUrl', value)}
          onUploadingChange={setUploading}
          locale={locale}
        />
      </Disclosure>

      <Disclosure title={t.coverImage} defaultOpen={Boolean(values.coverImage)}>
        <CoverImageUploader
          value={values.coverImage}
          onChange={(value) => set('coverImage', value)}
          onUploadingChange={setUploading}
          locale={locale}
        />
      </Disclosure>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {saved && !error && (
        <p className="text-sm text-emerald-600 dark:text-emerald-400" aria-live="polite">
          {t.saved}
        </p>
      )}

      <Button type="submit" variant="primary" disabled={busy || uploading}>
        {isNew ? (busy ? t.creating : t.create) : busy ? t.saving : t.save}
      </Button>
    </form>
  );
}
