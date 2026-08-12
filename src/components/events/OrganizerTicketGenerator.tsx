'use client';

import { useState } from 'react';
import Image from 'next/image';
import QRCode from 'qrcode';
import { Button, Field, Input, Select } from '@/components/ui';
import type { Dictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { formatPriceLabel } from '@/lib/money';

type TicketType = {
  id: string;
  name: string;
  remaining: number;
  priceCents: number;
  currency: string;
};
type GeneratedTicket = {
  id: string;
  attendeeName: string;
  ticketTypeName: string;
  qrPayload: string;
  qrDataUrl: string;
};

export function OrganizerTicketGenerator({
  eventId,
  ticketTypes,
  copy,
}: {
  eventId: string;
  ticketTypes: TicketType[];
  copy: Dictionary['eventDetail'];
}) {
  const [ticketTypeId, setTicketTypeId] = useState(ticketTypes[0]?.id ?? '');
  const [guestNames, setGuestNames] = useState(['']);
  const [generated, setGenerated] = useState<GeneratedTicket[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/organizer/events/${eventId}/tickets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketTypeId, guestNames }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? copy.generateFailed);
      const withImages = await Promise.all(
        (data.tickets as Omit<GeneratedTicket, 'qrDataUrl'>[]).map(async (ticket) => ({
          ...ticket,
          qrDataUrl: await QRCode.toDataURL(ticket.qrPayload, {
            errorCorrectionLevel: 'Q',
            margin: 4,
            width: 720,
          }),
        }))
      );
      setGenerated(withImages);
      setGuestNames(['']);
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.generateFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {ticketTypes.map((ticketType) => (
        <div
          key={ticketType.id}
          className="flex items-center justify-between rounded-xl bg-surface px-4 py-3 ring-1 ring-black/10 dark:ring-white/10"
        >
          <div>
            <p className="font-semibold text-ink">{ticketType.name}</p>
            <p className="text-sm text-muted">
              {fill(copy.ticketRemaining, { count: ticketType.remaining })}
            </p>
          </div>
          <p className="font-bold text-ink">
            {formatPriceLabel(ticketType.priceCents, ticketType.currency, {
              freeLabel: copy.free,
            })}
          </p>
        </div>
      ))}

      <Button
        type="button"
        variant="primary"
        size="lg"
        className="w-full rounded-full"
        aria-expanded={expanded}
        disabled={ticketTypes.length === 0}
        onClick={() => setExpanded((current) => !current)}
      >
        {copy.generateTickets}
      </Button>

      {expanded && (
        <form onSubmit={generate} className="flex flex-col gap-4">
          <Field label={copy.ticketType}>
            <Select value={ticketTypeId} onChange={(e) => setTicketTypeId(e.target.value)}>
              {ticketTypes.map((ticketType) => (
                <option key={ticketType.id} value={ticketType.id}>
                  {ticketType.name} · {ticketType.remaining}
                </option>
              ))}
            </Select>
          </Field>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-sm font-semibold text-ink">{copy.guestNames}</legend>
            {guestNames.map((name, index) => (
              <div key={index} className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Field label={fill(copy.guestName, { number: index + 1 })}>
                    <Input
                      value={name}
                      onChange={(e) =>
                        setGuestNames((current) =>
                          current.map((value, currentIndex) =>
                            currentIndex === index ? e.target.value : value
                          )
                        )
                      }
                      minLength={2}
                      maxLength={120}
                      required
                    />
                  </Field>
                </div>
                {guestNames.length > 1 && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() =>
                      setGuestNames((current) => current.filter((_, i) => i !== index))
                    }
                  >
                    {copy.removeGuest}
                  </Button>
                )}
              </div>
            ))}
          </fieldset>
          {guestNames.length < 20 && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setGuestNames((names) => [...names, ''])}
            >
              {copy.addGuest}
            </Button>
          )}
          {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? copy.generating : copy.generateTickets}
          </Button>
        </form>
      )}

      {expanded && generated.length > 0 && (
        <section className="flex flex-col gap-4 border-t border-black/10 pt-5 dark:border-white/10">
          <h3 className="font-bold text-ink">{copy.generated}</h3>
          {generated.map((ticket) => (
            <GeneratedTicketCard key={ticket.id} eventId={eventId} ticket={ticket} copy={copy} />
          ))}
        </section>
      )}
    </div>
  );
}

function GeneratedTicketCard({
  eventId,
  ticket,
  copy,
}: {
  eventId: string;
  ticket: GeneratedTicket;
  copy: Dictionary['eventDetail'];
}) {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function send() {
    setSending(true);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/organizer/events/${eventId}/tickets/${ticket.id}/email`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? copy.emailFailed);
      setMessage(copy.sent);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : copy.emailFailed);
    } finally {
      setSending(false);
    }
  }

  async function sendFromUserEmail() {
    setSharing(true);
    setMessage(null);
    try {
      const blob = await fetch(ticket.qrDataUrl).then((response) => response.blob());
      const file = new File([blob], filename, { type: 'image/png' });
      const shareData = {
        files: [file],
        title: `DondeGO ticket — ${ticket.attendeeName}`,
        text: `${ticket.attendeeName}\nhttps://dondego.cl`,
      };
      if (navigator.share && (!navigator.canShare || navigator.canShare(shareData))) {
        await navigator.share(shareData);
      } else {
        window.location.href = `mailto:?subject=${encodeURIComponent(shareData.title)}&body=${encodeURIComponent(
          `${shareData.text}\n\n${copy.emailAttachHint}`
        )}`;
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setMessage(copy.emailShareFailed);
      }
    } finally {
      setSharing(false);
    }
  }

  const filename = `dondego-${ticket.attendeeName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || ticket.id}.png`;
  return (
    <article className="rounded-xl bg-surface p-4 ring-1 ring-black/10 dark:ring-white/10">
      <p className="font-semibold text-ink">{ticket.attendeeName}</p>
      <p className="text-xs text-muted">{ticket.ticketTypeName}</p>
      <Image
        src={ticket.qrDataUrl}
        alt="QR"
        width={720}
        height={720}
        unoptimized
        className="mx-auto my-3 h-auto w-full max-w-64 rounded-lg bg-white p-2"
      />
      <a
        href="https://dondego.cl"
        className="mx-auto mb-3 block w-fit text-sm font-semibold text-coral no-underline hover:underline"
      >
        dondego.cl
      </a>
      <div className="grid gap-2 sm:grid-cols-2">
        <a href={ticket.qrDataUrl} download={filename} className="inline-flex min-h-10 items-center justify-center rounded-lg bg-ink px-4 text-sm font-semibold text-surface">
          {copy.save}
        </a>
        <div className="flex gap-2">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={copy.emailAddress} required />
          <Button type="button" variant="secondary" disabled={sending || !email} onClick={send}>
            {sending ? copy.sending : copy.email}
          </Button>
        </div>
      </div>
      <Button
        type="button"
        variant="primary"
        className="mt-2 w-full"
        disabled={sharing}
        onClick={sendFromUserEmail}
      >
        {sharing ? copy.openingEmail : copy.emailFromUser}
      </Button>
      {message && <p className="mt-2 text-xs text-muted">{message}</p>}
    </article>
  );
}
