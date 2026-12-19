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
import { DeleteEventButton } from '@/components/admin/DeleteEventButton';
import { DeletionRequestActions } from '@/components/admin/DeletionRequestActions';
import { requireAdminPage } from '@/lib/admin/guard';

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

export default async function AdminEventDetailPage(props: { params: Promise<{ id: string }> }) {
  await requireAdminPage();

  const params = await props.params;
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

  const [finance, recentOrders, deletionRequest] = await Promise.all([
    eventFinance(event.id),
    // The dashboard used to carry a platform-wide sales feed. Sales are per-
    // event work, so they read here instead — next to the event they belong to.
    prisma.order.findMany({
      where: { eventId: event.id, status: { in: ['PAID', 'paid'] } },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
    prisma.eventDeletionRequest.findFirst({
      where: { eventId: event.id, status: 'PENDING' },
      include: { requestedBy: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  // City first, then the street, then the venue name — and only the parts that
  // add something. `venue` is copied from the address whenever the organizer
  // leaves it blank, so the raw three columns often read "Santiago, Santiago,
  // Santiago".
  const location = eventLocationParts(event, ['city', 'address', 'venue']);
  const mapsUrl = eventMapsUrl(event, ['city', 'address', 'venue']);

  return (
    <div className="space-y-6">
      <div className="flex flex-col-reverse items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        {/* The chip leads on a phone, the way the app puts an event's state
            above its title; on a desktop it goes back to the right of it. */}
        <h1 className="min-w-0 break-words text-2xl font-bold text-ink">{event.title}</h1>
        <StatusBadge status={event.status} />
      </div>

      <Card className="flex flex-col gap-4 p-4 text-sm sm:flex-row sm:p-5">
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
            <Fact label="Type">{event.isFree ? 'Free' : 'Paid'}</Fact>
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

      {deletionRequest && (
        <Card className="space-y-3 border border-red-300 p-4 dark:border-red-800">
          <div>
            <p className="text-sm font-semibold text-ink">Deletion requested</p>
            <p className="text-xs text-muted">
              {deletionRequest.requestedBy.name} ({deletionRequest.requestedBy.email}) ·{' '}
              {formatDateTime(deletionRequest.createdAt)}
            </p>
            {deletionRequest.reason && (
              <p className="mt-1 text-sm text-body">{deletionRequest.reason}</p>
            )}
          </div>
          <DeletionRequestActions
            requestId={deletionRequest.id}
            eventTitle={event.title}
            redirectTo="/admin/deletion-requests"
          />
        </Card>
      )}

      <section>
        <h2 className="mb-3 text-lg font-bold text-ink">Moderation</h2>
        <ModerationActions eventId={event.id} status={event.status} />
        <div className="mt-3">
          <DeleteEventButton eventId={event.id} title={event.title} />
        </div>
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
              <div
                key={tt.id}
                className="flex flex-col items-start gap-1.5 p-4 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:p-3"
              >
                <span className="text-body">
                  {tt.name} · {formatPriceLabel(tt.priceCents, tt.currency)} · {tt.sold}/{tt.quantity}
                </span>
                <StatusBadge status={tt.status} />
              </div>
            ))}
          </Card>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-lg font-bold text-ink">Recent ticket sales</h2>
        {recentOrders.length === 0 ? (
          <Card className="p-6 text-sm text-muted">No paid orders yet.</Card>
        ) : (
          <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
            {recentOrders.map((order) => (
              <div key={order.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">{order.buyerName}</p>
                  <p className="truncate text-xs text-muted">
                    {order.buyerEmail} · {formatDateTime(order.createdAt)}
                  </p>
                </div>
                <span className="shrink-0 font-bold text-ink">
                  {formatMoney(order.totalCents, order.currency)}
                </span>
              </div>
            ))}
          </Card>
        )}
      </section>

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
