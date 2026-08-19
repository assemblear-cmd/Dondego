'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, DateTimePicker, Disclosure, Field, Input, Select, Textarea } from '@/components/ui';
import { CoverImageUploader } from '@/components/events/CoverImageUploader';
import { defaultLocale, type Locale } from '@/i18n/config';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { getOrganizerCopy } from '@/i18n/organizer';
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
  const t = getOrganizerCopy(locale).form;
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
      setError(t.errNeedName);
      return;
    }
    if (!values.startsAt || !values.endsAt) {
      setError(t.errNeedDates);
      return;
    }
    if (paid && !ticket.price && props.mode === 'create') {
      setError(t.errNeedPrice);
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
      if (!res.ok) throw new Error(data.error ?? t.errSaveFailed);

      if (props.mode === 'create') {
        router.push(`/organizer/events/${data.event.id}`);
      } else {
        router.refresh();
        setBusy(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errSaveFailed);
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
      <Field label={t.name}>
        <Input
          value={values.title}
          onChange={(e) => set('title', e.target.value)}
          autoFocus={props.mode === 'create'}
          placeholder={t.namePlaceholder}
          required
        />
      </Field>

      <Disclosure
        title={t.description}
        summary={values.description ? t.filledIn : t.optional}
        defaultOpen={Boolean(values.description || values.shortDescription)}
      >
        <Field label={t.shortDescription}>
          <Input
            value={values.shortDescription}
            onChange={(e) => set('shortDescription', e.target.value)}
            maxLength={280}
            placeholder={t.shortDescriptionPlaceholder}
          />
        </Field>
        <Field label={t.fullDescription}>
          <Textarea
            value={values.description}
            onChange={(e) => set('description', e.target.value)}
            rows={5}
            placeholder={t.fullDescriptionPlaceholder}
          />
        </Field>
        <Field label={t.category}>
          <Select value={values.category} onChange={(e) => set('category', e.target.value)}>
            {categoryOptions.map(({ slug, label }) => (
              <option key={slug} value={slug}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
      </Disclosure>

      <Disclosure title={t.schedule} summary={t.scheduleSummary}>
        <div className="grid gap-4 sm:grid-cols-2">
          <DateTimePicker
            label={t.starts}
            value={values.startsAt}
            onChange={(next) => set('startsAt', next)}
            locale={locale}
            disabled={busy !== null}
          />
          <DateTimePicker
            label={t.ends}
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
          <Field label={t.address}>
            <Input
              value={values.address}
              onChange={(e) => set('address', e.target.value)}
              placeholder={t.addressPlaceholder}
            />
          </Field>
          <Field label={t.city}>
            <Input value={values.city} onChange={(e) => set('city', e.target.value)} />
          </Field>
        </div>
      </Disclosure>

      <Disclosure
        title={t.tickets}
        summary={paid ? t.ticketsPaidSummary : t.ticketsFreeSummary}
      >
        <Field label={t.eventType}>
          <Select
            value={values.eventType}
            onChange={(e) => set('eventType', e.target.value as 'paid' | 'free')}
          >
            <option value="free">{t.freeOption}</option>
            <option value="paid">{t.paidOption}</option>
          </Select>
        </Field>

        {props.mode === 'create' ? (
          // A free event has no price to set, so it gets no price field. The
          // disabled input showing a permanent 0 was a control that could not
          // be used, taking a third of the row to say nothing.
          <div className={`grid gap-4 ${paid ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
            <Field label={t.ticketName}>
              <Input
                value={ticket.name}
                onChange={(e) => setTicket((prev) => ({ ...prev, name: e.target.value }))}
                placeholder={paid ? t.ticketNamePaidPlaceholder : t.ticketNameFreePlaceholder}
              />
            </Field>
            {paid && (
              <Field label={t.price}>
                <Input
                  type="number"
                  min={0}
                  value={ticket.price}
                  onChange={(e) => setTicket((prev) => ({ ...prev, price: e.target.value }))}
                />
              </Field>
            )}
            <Field label={t.capacity}>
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
          <p className="text-sm text-muted">{t.ticketTypesManagedElsewhere}</p>
        )}
      </Disclosure>

      <Disclosure
        title={t.picture}
        summary={values.coverImage ? t.posterAdded : t.posterDefault}
      >
        <CoverImageUploader
          locale={locale}
          value={values.coverImage}
          onChange={(value) => set('coverImage', value)}
          onUploadingChange={setCoverUploading}
          disabled={busy !== null}
        />
      </Disclosure>

      <Disclosure title={t.rules} summary={values.rules || hasContact ? t.filledIn : t.optional}>
        <Field label={t.houseRules}>
          <Textarea
            value={values.rules}
            onChange={(e) => set('rules', e.target.value)}
            rows={4}
            placeholder={t.houseRulesPlaceholder}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t.contactName}>
            <Input value={values.contactName} onChange={(e) => set('contactName', e.target.value)} />
          </Field>
          <Field label={t.contactEmail}>
            <Input
              type="email"
              value={values.contactEmail}
              onChange={(e) => set('contactEmail', e.target.value)}
            />
          </Field>
          <Field label={t.contactPhone}>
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
            ? t.uploadingPoster
            : props.mode === 'create'
              ? busy === 'publish'
                ? t.publishing
                : t.publish
              : busy
                ? t.saving
                : t.saveChanges}
        </Button>
        {props.mode === 'create' && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy !== null || coverUploading}
            onClick={() => void save(false)}
          >
            {busy === 'draft' ? t.saving : t.saveDraft}
          </Button>
        )}
      </div>

      {props.mode === 'create' && <p className="text-sm text-muted">{t.publishNote}</p>}
    </form>
  );
}
