'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, DateTimePicker, Disclosure, Field, Input, Select, Textarea } from '@/components/ui';
import { CoverImageUploader } from '@/components/events/CoverImageUploader';
import { defaultLocale, type Locale } from '@/i18n/config';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { defaultScheduleFormValues } from '@/lib/organizer/defaults';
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
  rules: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
};

export type EventFormTicket = {
  name: string;
  price: string;
  quantity: string;
};

const EMPTY_TICKET: EventFormTicket = { name: '', price: '', quantity: '' };

function emptyValues(): EventFormValues {
  const schedule = defaultScheduleFormValues();
  return {
    title: '',
    shortDescription: '',
    description: '',
    category: 'otros',
    address: '',
    city: 'Santiago',
    // Prefilled rather than blank: the event still needs a slot on the
    // calendar, and showing the default is how the organizer gets to disagree
    // with it.
    startsAt: schedule.startsAt,
    endsAt: schedule.endsAt,
    eventType: 'free',
    coverImage: '',
    rules: '',
    contactName: '',
    contactEmail: '',
    contactPhone: '',
  };
}

type EventFormProps = { locale?: Locale } & (
  | { mode: 'create'; eventId?: undefined; initial?: undefined }
  | { mode: 'edit'; eventId: string; initial: EventFormValues }
);

/**
 * Name in, event out. The title and the publish button are the whole required
 * path; description, schedule, place, tickets, picture and rules sit in
 * collapsed blocks the organizer opens only if they have something to put
 * there.
 */
export function EventForm(props: EventFormProps) {
  const locale = props.locale ?? defaultLocale;
  const router = useRouter();
  const [values, setValues] = useState<EventFormValues>(props.initial ?? emptyValues);
  const [ticket, setTicket] = useState<EventFormTicket>(EMPTY_TICKET);
  const [busy, setBusy] = useState<null | 'draft' | 'publish'>(null);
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

  const paid = values.eventType === 'paid';

  async function save(publish: boolean) {
    if (!values.title.trim()) {
      setError('Give the event a name.');
      return;
    }
    if (!values.startsAt || !values.endsAt) {
      setError('Pick a start and an end date.');
      return;
    }
    if (paid && !ticket.price && props.mode === 'create') {
      setError('A paid event needs a ticket price — open the Tickets block.');
      return;
    }

    setBusy(publish ? 'publish' : 'draft');
    setError(null);

    const ticketPayload =
      props.mode === 'create' && (ticket.name || ticket.price || ticket.quantity)
        ? {
            name: ticket.name || undefined,
            // A free event is free whatever the price box last held: an
            // organizer who typed a price, then switched the type to free,
            // must not have that number follow them to checkout.
            price: paid && ticket.price ? Number(ticket.price) : 0,
            quantity: ticket.quantity ? Number(ticket.quantity) : undefined,
          }
        : undefined;

    try {
      const res = await fetch(
        props.mode === 'create' ? '/api/organizer/events' : `/api/organizer/events/${props.eventId}`,
        {
          method: props.mode === 'create' ? 'POST' : 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            props.mode === 'create' ? { ...values, ticket: ticketPayload, publish } : values
          ),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? 'Could not save the event.');

      if (props.mode === 'create') {
        router.push(`/organizer/events/${data.event.id}`);
      } else {
        router.refresh();
        setBusy(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the event.');
      setBusy(null);
    }
  }

  const hasContact = Boolean(values.contactName || values.contactEmail || values.contactPhone);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save(props.mode === 'create');
      }}
      className="space-y-4"
    >
      <Field label="Name of the event">
        <Input
          value={values.title}
          onChange={(e) => set('title', e.target.value)}
          autoFocus={props.mode === 'create'}
          placeholder="e.g. Noche de jazz en Bellavista"
          required
        />
      </Field>

      <Disclosure
        title="Description"
        summary={values.description ? 'Filled in' : 'Optional'}
        defaultOpen={Boolean(values.description || values.shortDescription)}
      >
        <Field label="Short description">
          <Input
            value={values.shortDescription}
            onChange={(e) => set('shortDescription', e.target.value)}
            maxLength={280}
            placeholder="One line for listings"
          />
        </Field>
        <Field label="Full description">
          <Textarea
            value={values.description}
            onChange={(e) => set('description', e.target.value)}
            rows={5}
            placeholder="What happens, who is playing, what to expect"
          />
        </Field>
        <Field label="Category">
          <Select value={values.category} onChange={(e) => set('category', e.target.value)}>
            {categoryOptions.map(({ slug, label }) => (
              <option key={slug} value={slug}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
      </Disclosure>

      <Disclosure title="Schedule" summary="Tomorrow 20:00 unless you change it">
        <div className="grid gap-4 sm:grid-cols-2">
          <DateTimePicker
            label="Starts"
            value={values.startsAt}
            onChange={(next) => set('startsAt', next)}
            locale={locale}
            disabled={busy !== null}
          />
          <DateTimePicker
            label="Ends"
            value={values.endsAt}
            onChange={(next) => set('endsAt', next)}
            locale={locale}
            minDate={values.startsAt.slice(0, 10) || undefined}
            disabled={busy !== null}
          />
        </div>
      </Disclosure>

      <Disclosure
        title="Place"
        summary={values.address ? `${values.address}, ${values.city}` : values.city}
        defaultOpen={Boolean(values.address)}
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
          <Field label="Address">
            <Input
              value={values.address}
              onChange={(e) => set('address', e.target.value)}
              placeholder="Street and number, or the venue name"
            />
          </Field>
          <Field label="City">
            <Input value={values.city} onChange={(e) => set('city', e.target.value)} />
          </Field>
        </div>
      </Disclosure>

      <Disclosure
        title="Tickets"
        summary={paid ? 'Paid — set a price' : 'Free entry, no QR tickets'}
      >
        <Field label="Event type">
          <Select
            value={values.eventType}
            onChange={(e) => set('eventType', e.target.value as 'paid' | 'free')}
          >
            <option value="free">Free (no QR tickets, scanner is a paid add-on)</option>
            <option value="paid">Paid (tickets via Stripe, QR scanner included)</option>
          </Select>
        </Field>

        {props.mode === 'create' ? (
          // A free event has no price to set, so it gets no price field. The
          // disabled input showing a permanent 0 was a control that could not
          // be used, taking a third of the row to say nothing.
          <div className={`grid gap-4 ${paid ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
            <Field label="Ticket name">
              <Input
                value={ticket.name}
                onChange={(e) => setTicket((prev) => ({ ...prev, name: e.target.value }))}
                placeholder={paid ? 'General admission' : 'Free entry'}
              />
            </Field>
            {paid && (
              <Field label="Price (CLP)">
                <Input
                  type="number"
                  min={0}
                  value={ticket.price}
                  onChange={(e) => setTicket((prev) => ({ ...prev, price: e.target.value }))}
                />
              </Field>
            )}
            <Field label="Capacity">
              <Input
                type="number"
                min={1}
                value={ticket.quantity}
                onChange={(e) => setTicket((prev) => ({ ...prev, quantity: e.target.value }))}
                placeholder="100"
              />
            </Field>
          </div>
        ) : (
          <p className="text-sm text-muted">
            Ticket types are managed on the event&apos;s Tickets page.
          </p>
        )}
      </Disclosure>

      <Disclosure title="Picture" summary={values.coverImage ? 'Poster added' : 'Black poster with the name'}>
        <CoverImageUploader
          value={values.coverImage}
          onChange={(value) => set('coverImage', value)}
          onUploadingChange={setCoverUploading}
          disabled={busy !== null}
        />
      </Disclosure>

      <Disclosure title="Rules" summary={values.rules || hasContact ? 'Filled in' : 'Optional'}>
        <Field label="House rules">
          <Textarea
            value={values.rules}
            onChange={(e) => set('rules', e.target.value)}
            rows={4}
            placeholder="Age limits, dress code, what not to bring…"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Contact name">
            <Input value={values.contactName} onChange={(e) => set('contactName', e.target.value)} />
          </Field>
          <Field label="Contact email">
            <Input
              type="email"
              value={values.contactEmail}
              onChange={(e) => set('contactEmail', e.target.value)}
            />
          </Field>
          <Field label="Contact phone">
            <Input value={values.contactPhone} onChange={(e) => set('contactPhone', e.target.value)} />
          </Field>
        </div>
      </Disclosure>

      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={busy !== null || coverUploading}>
          {coverUploading
            ? 'Uploading poster…'
            : props.mode === 'create'
              ? busy === 'publish'
                ? 'Publishing…'
                : 'Publish'
              : busy
                ? 'Saving…'
                : 'Save changes'}
        </Button>
        {props.mode === 'create' && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy !== null || coverUploading}
            onClick={() => void save(false)}
          >
            {busy === 'draft' ? 'Saving…' : 'Save as draft'}
          </Button>
        )}
      </div>

      {props.mode === 'create' && (
        <p className="text-sm text-muted">
          Publishing sends the event to moderation. Everything you skipped can be added afterwards.
        </p>
      )}
    </form>
  );
}
