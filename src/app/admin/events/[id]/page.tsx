import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { eventFinance } from '@/lib/finance/ledger';
import { formatMoney, formatPriceLabel } from '@/lib/money';
import { formatDate, formatDateTime, formatTime } from '@/lib/format';
import { eventLocationParts, eventMapsUrl, LOCATION_TBA } from '@/lib/event-display';
import { Card, TitlePoster } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { ModerationActions } from '@/components/admin/ModerationActions';

export const dynamic = 'force-dynamic';

/** One label/value row of the facts grid, so the values line up in a column. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="font-semibold text-ink">{label}</dt>
      <dd className="min-w-0 break-words text-body">{children}</dd>
    </>
  );
}

export default async function AdminEventDetailPage({ params }: { params: { id: string } }) {
  const event = await prisma.event.findUnique({
    where: { id: params.id },
    include: {
      organizer: { select: { name: true, email: true } },
      ticketTypes: true,
      moderationLogs: {
        include: { actor: { select: { email: true } } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
  });
  if (!event) notFound();

  const finance = await eventFinance(event.id);

  // City first, then the street, then the venue name — and only the parts that
  // add something. `venue` is copied from the address whenever the organizer
  // leaves it blank, so the raw three columns often read "Santiago, Santiago,
  // Santiago".
  const location = eventLocationParts(event, ['city', 'address', 'venue']);
  const mapsUrl = eventMapsUrl(event, ['city', 'address', 'venue']);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">{event.title}</h1>
        <StatusBadge status={event.status} />
      </div>

      <Card className="flex flex-col gap-4 p-5 text-sm sm:flex-row">
        {/* The artwork is half of what a moderator approves, so it sits next to
            the facts instead of below them. TitlePoster stays underneath as the
            fallback for a missing or broken image URL. */}
        <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded bg-neutral-900 sm:w-56">
          <TitlePoster title={event.title} />
          {event.coverImage && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              alt={`${event.title} poster`}
              src={event.coverImage}
              className="absolute inset-0 z-10 h-full w-full object-cover"
            />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-4">
          <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1.5">
            {/* Start and end sit one under the other, each as date then time:
                a moderator checks that the event ends after it starts, and two
                full timestamps chained by an arrow made that a reading task. */}
            <Fact label="Starts">
              {formatDate(event.startsAt)}
              <span className="ml-2 text-muted">{formatTime(event.startsAt)}</span>
            </Fact>
            <Fact label="Ends">
              {formatDate(event.endsAt)}
              <span className="ml-2 text-muted">{formatTime(event.endsAt)}</span>
            </Fact>
            <Fact label="Where">
              {location.join(', ') || LOCATION_TBA}
              {mapsUrl && (
                <>
                  {' · '}
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="underline decoration-dotted underline-offset-2 hover:text-ink"
                  >
                    Google Maps
                  </a>
                </>
              )}
            </Fact>
            <Fact label="Type">
              {event.isFree ? 'Free' : 'Paid'}
              {event.isFree &&
                ` · scanner add-on ${event.scannerAddonPaid ? 'active' : 'not purchased'}`}
            </Fact>
            <Fact label="Organizer">
              {event.organizer.name} ({event.organizer.email})
            </Fact>
            <Fact label="Contact">
              {event.contactName ?? '—'} · {event.contactEmail ?? '—'} · {event.contactPhone ?? '—'}
            </Fact>
            {event.moderationNotes && (
              <Fact label="Moderation notes">{event.moderationNotes}</Fact>
            )}
          </dl>

          {/* The description gets its own block rather than trailing a bold
              label on one line: it is the longest field on the page, and
              `break-words` keeps a pasted wall of text inside the card instead
              of stretching the layout. */}
          <div className="space-y-1">
            <p className="font-semibold text-ink">Description</p>
            <p className="whitespace-pre-line break-words text-body">
              {event.description.trim() || '—'}
            </p>
          </div>
        </div>
      </Card>

      <section>
        <h2 className="mb-3 text-lg font-bold text-ink">Moderation</h2>
        <ModerationActions eventId={event.id} status={event.status} />
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-lg font-bold text-ink">{finance.soldTickets}</p>
          <p className="text-xs text-muted">Sold</p>
        </Card>
        <Card className="p-4">
          <p className="text-lg font-bold text-ink">{finance.checkedInTickets}</p>
          <p className="text-xs text-muted">Checked in</p>
        </Card>
        <Card className="p-4">
          <p className="text-lg font-bold text-ink">{formatMoney(finance.grossClp)}</p>
          <p className="text-xs text-muted">Gross</p>
        </Card>
        <Card className="p-4">
          <p className="text-lg font-bold text-ink">{formatMoney(finance.commissionClp)}</p>
          <p className="text-xs text-muted">Commission</p>
        </Card>
      </div>

      {event.ticketTypes.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-bold text-ink">Ticket types</h2>
          <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
            {event.ticketTypes.map((tt) => (
              <div key={tt.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <span className="text-body">
                  {tt.name} · {formatPriceLabel(tt.priceCents, tt.currency)} · {tt.sold}/{tt.quantity}
                </span>
                <StatusBadge status={tt.status} />
              </div>
            ))}
          </Card>
        </section>
      )}

      {event.moderationLogs.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-bold text-ink">Moderation history</h2>
          <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
            {event.moderationLogs.map((log) => (
              <div key={log.id} className="p-3 text-sm">
                <p className="font-semibold text-ink">
                  {log.action} <span className="font-normal text-muted">by {log.actor.email}</span>
                </p>
                <p className="text-xs text-muted">{formatDateTime(log.createdAt)}</p>
                {log.notes && <p className="mt-1 text-body">{log.notes}</p>}
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}
