'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, DateTimePicker, Field, Input, Select, Textarea } from '@/components/ui';
import { CoverImageUploader } from '@/components/events/CoverImageUploader';
import { defaultLocale, type Locale } from '@/i18n/config';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { EVENT_CATEGORIES } from '@/lib/taxonomy';

export type EventFormValues = {
  title: string;
  shortDescription: string;
  description: string;
  category: string;
  address: string;
  city: string;
  startsAt: string;
  endsAt: string;
  eventType: 'paid' | 'free';
  coverImage: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
};

const EMPTY: EventFormValues = {
  title: '',
  shortDescription: '',
  description: '',
  category: 'otros',
  address: '',
  city: 'Santiago',
  startsAt: '',
  endsAt: '',
  eventType: 'paid',
  coverImage: '',
  contactName: '',
  contactEmail: '',
  contactPhone: '',
};

type EventFormProps = { locale?: Locale } & (
  | { mode: 'create'; eventId?: undefined; initial?: undefined }
  | { mode: 'edit'; eventId: string; initial: EventFormValues }
);

export function EventForm(props: EventFormProps) {
  const locale = props.locale ?? defaultLocale;
  const router = useRouter();
  const [values, setValues] = useState<EventFormValues>(props.initial ?? EMPTY);
  const [busy, setBusy] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The stored value stays the canonical Spanish slug; only the label is
  // localized. Sorted by that label so the list reads alphabetically in
  // whichever language is active, with "Other" pinned to the bottom.
  const categoryOptions = useMemo(
    () =>
      EVENT_CATEGORIES.map((slug) => ({ slug, label: eventCategoryLabel(locale, slug) })).sort(
        (a, b) => {
          if (a.slug === 'otros') return 1;
          if (b.slug === 'otros') return -1;
          return a.label.localeCompare(b.label, locale);
        }
      ),
    [locale]
  );

  function set<K extends keyof EventFormValues>(key: K, value: EventFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // The pickers hold a combined `YYYY-MM-DDTHH:mm`, but a button cannot be
    // `required`, so the empty case is checked here.
    if (!values.startsAt || !values.endsAt) {
      setError('Pick a start and an end date.');
      return;
    }
    setBusy(true);
    setError(null);
    const payload = values;

    try {
      const res = await fetch(
        props.mode === 'create' ? '/api/organizer/events' : `/api/organizer/events/${props.eventId}`,
        {
          method: props.mode === 'create' ? 'POST' : 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? 'Could not save the event.');
      if (props.mode === 'create') {
        router.push(`/organizer/events/${data.event.id}`);
      } else {
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the event.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Field label="Title">
        <Input value={values.title} onChange={(e) => set('title', e.target.value)} required minLength={3} />
      </Field>

      <Field label="Short description (optional)">
        <Input
          value={values.shortDescription}
          onChange={(e) => set('shortDescription', e.target.value)}
          maxLength={280}
        />
      </Field>

      <Field label="Full description">
        <Textarea
          value={values.description}
          onChange={(e) => set('description', e.target.value)}
          rows={5}
          required
          minLength={10}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category">
          <Select value={values.category} onChange={(e) => set('category', e.target.value)}>
            {categoryOptions.map(({ slug, label }) => (
              <option key={slug} value={slug}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Event type">
          <Select
            value={values.eventType}
            onChange={(e) => set('eventType', e.target.value as 'paid' | 'free')}
          >
            <option value="paid">Paid (tickets via Stripe, scanner included)</option>
            <option value="free">Free (scanner is a paid add-on)</option>
          </Select>
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <Field label="Address">
          <Input value={values.address} onChange={(e) => set('address', e.target.value)} required />
        </Field>
        <Field label="City">
          <Input value={values.city} onChange={(e) => set('city', e.target.value)} required />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <DateTimePicker
          label="Starts"
          value={values.startsAt}
          onChange={(next) => set('startsAt', next)}
          locale={locale}
          disabled={busy}
        />
        <DateTimePicker
          label="Ends"
          value={values.endsAt}
          onChange={(next) => set('endsAt', next)}
          locale={locale}
          minDate={values.startsAt.slice(0, 10) || undefined}
          disabled={busy}
        />
      </div>

      <CoverImageUploader
        value={values.coverImage}
        onChange={(value) => set('coverImage', value)}
        onUploadingChange={setCoverUploading}
        disabled={busy}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Contact name">
          <Input value={values.contactName} onChange={(e) => set('contactName', e.target.value)} required />
        </Field>
        <Field label="Contact email">
          <Input
            type="email"
            value={values.contactEmail}
            onChange={(e) => set('contactEmail', e.target.value)}
            required
          />
        </Field>
        <Field label="Contact phone (optional)">
          <Input value={values.contactPhone} onChange={(e) => set('contactPhone', e.target.value)} />
        </Field>
      </div>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      <Button type="submit" variant="primary" disabled={busy || coverUploading}>
        {coverUploading ? 'Uploading poster…' : busy ? 'Saving…' : props.mode === 'create' ? 'Save draft' : 'Save changes'}
      </Button>
    </form>
  );
}
