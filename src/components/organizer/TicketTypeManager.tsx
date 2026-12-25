'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Card, Field, Input, Select } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { formatPriceLabel } from '@/lib/money';
import { FREE_TYPE_ORDER_LIMIT } from '@/lib/tickets/free-allowance';
import type { Locale } from '@/i18n/config';
import { getOrganizerCopy, statusLabel } from '@/i18n/organizer';

export type TicketTypeRow = {
  id: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  quantity: number;
  sold: number;
  perOrderLimit: number | null;
  salesStartAt: string;
  salesEndAt: string;
  status: string;
};

const STATUSES = ['DRAFT', 'ACTIVE', 'PAUSED', 'SOLD_OUT', 'ARCHIVED'];

export function TicketTypeManager({
  eventId,
  isFree,
  editable = true,
  ticketTypes,
  locale,
}: {
  eventId: string;
  isFree: boolean;
  editable?: boolean;
  ticketTypes: TicketTypeRow[];
  locale: Locale;
}) {
  const router = useRouter();
  const t = getOrganizerCopy(locale).ticketTypes;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    price: isFree ? '0' : '',
    quantity: '',
    perOrderLimit: '',
    salesStartAt: '',
    salesEndAt: '',
  });

  async function callApi(url: string, method: string, body: unknown) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.requestFailed);
      router.refresh();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : t.requestFailed);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function createTicketType(e: React.FormEvent) {
    e.preventDefault();
    const ok = await callApi(`/api/organizer/events/${eventId}/ticket-types`, 'POST', {
      name: form.name,
      description: form.description,
      price: Number(form.price || 0),
      currency: 'CLP',
      quantity: Number(form.quantity || 0),
      perOrderLimit: form.perOrderLimit ? Number(form.perOrderLimit) : undefined,
      salesStartAt: form.salesStartAt,
      salesEndAt: form.salesEndAt,
      status: 'ACTIVE',
    });
    if (ok) {
      setForm({
        name: '',
        description: '',
        price: isFree ? '0' : '',
        quantity: '',
        perOrderLimit: '',
        salesStartAt: '',
        salesEndAt: '',
      });
    }
  }

  return (
    <div className="space-y-6">
      {ticketTypes.length === 0 ? (
        <Card className="p-8 text-center text-muted">{t.empty}</Card>
      ) : (
        <div className="space-y-3">
          {ticketTypes.map((tt) => (
            <Card key={tt.id} className="p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">{tt.name}</p>
                  <p className="text-sm text-muted">
                    {/* A free event never prints an amount, not even "$0". */}
                    {isFree
                      ? t.free
                      : formatPriceLabel(tt.price, tt.currency, { freeLabel: t.free })}{' '}
                    ·{' '}
                    {t.soldLine(tt.sold, tt.quantity)}
                    {/* Checkout caps a free type even when no limit was saved. */}
                    {tt.perOrderLimit
                      ? t.perOrderMax(tt.perOrderLimit)
                      : tt.price === 0
                        ? t.perOrderMax(FREE_TYPE_ORDER_LIMIT)
                        : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StatusBadge status={tt.status} locale={locale} kind="generic" />
                  <Select
                    aria-label={t.changeStatus(tt.name)}
                    value={tt.status}
                    className="w-36"
                    disabled={busy || !editable}
                    onChange={(e) =>
                      callApi(`/api/organizer/ticket-types/${tt.id}`, 'PATCH', {
                        status: e.target.value,
                      })
                    }
                  >
                    {STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {statusLabel(status, locale, 'generic')}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {!editable && (
        <Card className="p-4 text-sm text-muted">{t.locked}</Card>
      )}

      {editable && (
      <Card className="p-5">
        <h2 className="mb-4 text-lg font-bold text-ink">{t.addTitle}</h2>
        <form onSubmit={createTicketType} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.name}>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </Field>
            {/* A free event only accepts 0, which the backend enforces anyway,
                so the price field is not shown at all. */}
            {!isFree && (
              <Field label={t.price}>
                <Input
                  type="number"
                  min={0}
                  step={1}
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  required
                />
              </Field>
            )}
          </div>
          <Field label={t.descriptionOptional}>
            <Input
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.quantity}>
              <Input
                type="number"
                min={1}
                step={1}
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                required
              />
            </Field>
            <Field label={t.perOrderLimit}>
              <Input
                type="number"
                min={1}
                step={1}
                value={form.perOrderLimit}
                onChange={(e) => setForm({ ...form, perOrderLimit: e.target.value })}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.salesStart}>
              <Input
                type="datetime-local"
                value={form.salesStartAt}
                onChange={(e) => setForm({ ...form, salesStartAt: e.target.value })}
              />
            </Field>
            <Field label={t.salesEnd}>
              <Input
                type="datetime-local"
                value={form.salesEndAt}
                onChange={(e) => setForm({ ...form, salesEndAt: e.target.value })}
              />
            </Field>
          </div>

          {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? t.saving : t.add}
          </Button>
        </form>
      </Card>
      )}
    </div>
  );
}
