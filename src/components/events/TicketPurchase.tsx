'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Field, Input } from '@/components/ui';
import type { Dictionary } from '@/i18n/config';
import { formatMoney, formatPriceLabel } from '@/lib/money';
import {
  FREE_ACCOUNT_TICKET_LIMIT,
  FREE_GUEST_TICKET_LIMIT,
  freeTicketLimit,
} from '@/lib/tickets/free-allowance';

// Public ticket purchase widget for the new checkout: free orders confirm
// instantly, paid orders redirect to Stripe Checkout. Prices are display-only
// here — the server recomputes everything from DB rows.
//
// Free seats carry the allowance from src/lib/tickets/free-allowance.ts: a
// guest may take one, a signed-in visitor up to three, and anything past the
// first seat names the person attending on it. The widget mirrors those rules
// so the limit is visible while choosing rather than only on submit; the
// checkout route is what actually enforces them.

type PurchasableTicketType = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  remaining: number;
  perOrderLimit: number | null;
};

/** The signed-in visitor, or null for a guest checkout. */
type Viewer = { name: string; email: string } | null;

/** Fills the {placeholders} in a dictionary string. */
function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key) =>
    key in values ? String(values[key]) : whole
  );
}

export function TicketPurchase({
  eventId,
  ticketTypes,
  viewer = null,
  copy,
}: {
  eventId: string;
  ticketTypes: PurchasableTicketType[];
  viewer?: Viewer;
  // The widget is interactive, so the event page resolves the language and
  // hands its copy down rather than the widget reading the locale cookie.
  copy: Dictionary['ticketWidget'];
}) {
  const router = useRouter();
  const [quantities, setQuantities] = useState<Record<string, number>>(
    Object.fromEntries(ticketTypes.map((tt) => [tt.id, 0]))
  );
  // Attendee names per free ticket type, indexed by seat.
  const [attendees, setAttendees] = useState<Record<string, string[]>>({});
  const [buyerName, setBuyerName] = useState(viewer?.name ?? '');
  const [buyerEmail, setBuyerEmail] = useState(viewer?.email ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSignedIn = viewer !== null;
  const freeLimit = freeTicketLimit(isSignedIn);
  const currency = ticketTypes[0]?.currency ?? 'CLP';
  const totalQty = Object.values(quantities).reduce((sum, qty) => sum + qty, 0);
  const total = ticketTypes.reduce(
    (sum, tt) => sum + tt.priceCents * (quantities[tt.id] ?? 0),
    0
  );
  // Free seats chosen so far — the allowance counts them across ticket types.
  const freeQty = ticketTypes.reduce(
    (sum, tt) => sum + (tt.priceCents === 0 ? quantities[tt.id] ?? 0 : 0),
    0
  );
  // Only an order that costs nothing is rationed; adding a paid ticket makes
  // this an ordinary purchase.
  const isFreeOrder = totalQty > 0 && total === 0;
  const needsAttendeeNames = isFreeOrder && totalQty > 1;

  function setQty(id: string, next: number) {
    setQuantities((prev) => ({ ...prev, [id]: next }));
    // Drop the names of seats that no longer exist, keep the ones typed.
    setAttendees((prev) => ({ ...prev, [id]: (prev[id] ?? []).slice(0, next) }));
  }

  function setAttendee(id: string, seat: number, name: string) {
    setAttendees((prev) => {
      const names = [...(prev[id] ?? [])];
      names[seat] = name;
      return { ...prev, [id]: names };
    });
  }

  function attendeeNamesFor(id: string, qty: number): string[] {
    return Array.from({ length: qty }, (_unused, seat) => attendees[id]?.[seat] ?? '');
  }

  async function checkout(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId,
          buyerName,
          buyerEmail,
          items: Object.entries(quantities).map(([ticketTypeId, quantity]) => ({
            ticketTypeId,
            quantity,
            ...(needsAttendeeNames && quantity > 0
              ? { attendeeNames: attendeeNamesFor(ticketTypeId, quantity) }
              : {}),
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? copy.checkoutFailed);
      if (data.free) {
        router.push(`/checkout/result?order=${data.orderId}&outcome=success`);
      } else {
        window.location.href = data.url;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.checkoutFailed);
      setBusy(false);
    }
  }

  if (ticketTypes.length === 0) {
    return <p className="text-sm text-muted">{copy.notOnSale}</p>;
  }

  return (
    <form onSubmit={checkout} className="flex flex-col gap-4">
      {ticketTypes.map((tt) => {
        const soldOut = tt.remaining <= 0;
        const isFreeType = tt.priceCents === 0;
        const qty = quantities[tt.id] ?? 0;
        // A free type is capped by the buyer's allowance, counted across every
        // free type in the cart, not just this one.
        const freeHeadroom = isFreeType ? qty + Math.max(0, freeLimit - freeQty) : Infinity;
        const maxQty = Math.min(tt.remaining, tt.perOrderLimit ?? 10, 10, freeHeadroom);
        return (
          <div key={tt.id} className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium leading-tight text-ink">{tt.name}</p>
              <p className="mt-0.5 text-xs text-muted">
                {formatPriceLabel(tt.priceCents, tt.currency)}
                {soldOut
                  ? ` · ${copy.soldOut}`
                  : tt.remaining <= 10
                    ? ` · ${fill(copy.remaining, { count: tt.remaining })}`
                    : ''}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                aria-label={fill(copy.fewer, { name: tt.name })}
                disabled={qty <= 0}
                onClick={() => setQty(tt.id, Math.max(0, qty - 1))}
              >
                −
              </Button>
              <span className="w-6 text-center text-sm font-semibold text-ink">{qty}</span>
              <Button
                variant="secondary"
                size="sm"
                aria-label={fill(copy.more, { name: tt.name })}
                disabled={soldOut || qty >= maxQty}
                onClick={() => setQty(tt.id, qty + 1)}
              >
                +
              </Button>
            </div>
          </div>
        );
      })}

      {/* The allowance, stated before the buyer bumps into it. */}
      {ticketTypes.some((tt) => tt.priceCents === 0 && tt.remaining > 0) && (
        <p className="text-xs text-muted">
          {isSignedIn ? (
            fill(copy.freeAccountAllowance, { limit: FREE_ACCOUNT_TICKET_LIMIT })
          ) : (
            <>
              {fill(copy.freeGuestAllowance, { limit: FREE_GUEST_TICKET_LIMIT })}{' '}
              <Link href="/login" className="font-semibold text-coral">
                {copy.signIn}
              </Link>{' '}
              {fill(copy.freeGuestUpsell, { limit: FREE_ACCOUNT_TICKET_LIMIT })}
            </>
          )}
        </p>
      )}

      {totalQty > 0 && (
        <>
          <div className="border-t border-black/10 pt-3 dark:border-white/10">
            <p className="flex items-center justify-between text-sm">
              <span className="text-muted">{copy.total}</span>
              <span className="font-bold text-ink">
                {total === 0 ? copy.free : formatMoney(total, currency)}
              </span>
            </p>
          </div>
          <Field label={needsAttendeeNames ? copy.buyerNameContact : copy.buyerName}>
            <Input value={buyerName} onChange={(e) => setBuyerName(e.target.value)} required minLength={2} />
          </Field>
          <Field label={copy.buyerEmail}>
            <Input
              type="email"
              value={buyerEmail}
              onChange={(e) => setBuyerEmail(e.target.value)}
              required
            />
          </Field>

          {/* One ticket, one attendee: past the first seat the buyer says who
              each one is for, and those names go on the QR tickets. */}
          {needsAttendeeNames && (
            <fieldset className="flex flex-col gap-3 border-t border-black/10 pt-3 dark:border-white/10">
              <legend className="text-sm font-semibold text-ink">{copy.whoIsAttending}</legend>
              <p className="text-xs text-muted">{fill(copy.attendeeHint, { count: totalQty })}</p>
              {ticketTypes.map((tt) => {
                const qty = quantities[tt.id] ?? 0;
                if (qty === 0) return null;
                return Array.from({ length: qty }, (_unused, seat) => (
                  <Field
                    key={`${tt.id}-${seat}`}
                    label={
                      ticketTypes.length > 1
                        ? fill(copy.attendeeOfType, { name: tt.name, seat: seat + 1 })
                        : fill(copy.attendee, { seat: seat + 1 })
                    }
                  >
                    <Input
                      value={attendees[tt.id]?.[seat] ?? ''}
                      onChange={(e) => setAttendee(tt.id, seat, e.target.value)}
                      required
                      minLength={2}
                      maxLength={120}
                      autoComplete="off"
                    />
                  </Field>
                ));
              })}
            </fieldset>
          )}
        </>
      )}

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      <Button type="submit" variant="primary" disabled={busy || totalQty === 0}>
        {busy ? copy.processing : total === 0 ? copy.getFree : copy.payWithStripe}
      </Button>
    </form>
  );
}
