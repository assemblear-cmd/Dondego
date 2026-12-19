import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';
import { eventLocationLine } from '@/lib/event-display';
import { isEventEditable, isEventInModeration } from '@/lib/event-status';
import { formatDateTime } from '@/lib/format';
import { Card, TitlePoster } from '@/components/ui';
import { eventHasHistory } from '@/lib/organizer/event-deletion';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { SubmitEventButton } from '@/components/organizer/SubmitEventButton';
import { DeleteEventButton } from '@/components/organizer/DeleteEventButton';
import { EventActionsMenu } from '@/components/organizer/EventActionsMenu';
import { EventForm } from '@/components/organizer/EventForm';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy, type OrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

// A free event has no revenue, no commission and no payouts, so its console
// never shows the Finance area — the whole money side of the product only
// exists for paid events.
function subNav(isFree: boolean, t: OrganizerCopy) {
  return [
    { suffix: 'tickets', label: t.event.tabTickets },
    { suffix: 'access', label: t.event.tabAccess },
    ...(isFree ? [] : [{ suffix: 'finance', label: t.event.tabFinance }]),
  ];
}

export default async function OrganizerEventPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = (await getCurrentUser())!;
  const locale = await getLocale();
  const t = getOrganizerCopy(locale);

  const event = await prisma.event.findUnique({ where: { id: params.id } });
  if (!event || (!isAdmin(user) && event.organizerId !== user.id)) notFound();

  const [hasHistory, lastDeletionRequest] = await Promise.all([
    eventHasHistory(event.id),
    // Only the newest matters: a declined one is the answer to show, a pending
    // one replaces the button until an admin gets to it.
    prisma.eventDeletionRequest.findFirst({
      where: { eventId: event.id },
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  const deletable = !hasHistory;
  const awaitingAdmin = lastDeletionRequest?.status === 'PENDING';
  const editable = isEventEditable(event.status);
  const inModeration = isEventInModeration(event.status);
  const archived = ['ARCHIVED', 'CANCELLED', 'COMPLETED'].includes(event.status);

  // Every action leaves the console the same way, so they all go behind one
  // "Options" menu above the event — the page itself opens with the event:
  // poster, name, date, address, blurb. Numbers live on the pages that own them
  // (Tickets, Finance) instead of being mirrored here.
  const actions = [
    ...(editable ? [{ href: '#edit-event', label: t.event.editEvent }] : []),
    ...subNav(event.isFree, t).map((item) => ({
      href: `/organizer/events/${event.id}/${item.suffix}`,
      label: item.label,
    })),
    {
      href: `/organizer/scanner?eventId=${encodeURIComponent(event.id)}`,
      label: t.event.scanner,
      // Nothing can be checked in at a door that has not been verified yet, so
      // the row stays in the list and says why instead of disappearing.
      locked: inModeration,
      lockedHint: t.event.scannerLocked,
    },
    // Always available: even on a published event the owner's own visit shows
    // organizer controls instead of the buy widget, so this is the only way to
    // see the outsider's page.
    { href: `/events/${event.id}/preview`, label: t.event.previewPage },
    ...(event.status === 'PUBLISHED'
      ? [{ href: `/events/${event.id}`, label: t.event.publicPage }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <EventActionsMenu label={t.event.options} items={actions} />
        {editable && <SubmitEventButton eventId={event.id} locale={locale} />}
      </div>

      {event.status === 'REJECTED' && event.moderationNotes && (
        <Card className="border border-red-300 p-4 text-sm dark:border-red-800">
          <p className="font-semibold text-ink">{t.event.rejectedTitle}</p>
          <p className="mt-1 text-body">{event.moderationNotes}</p>
          <p className="mt-1 text-muted">{t.event.rejectedHint}</p>
        </Card>
      )}

      {archived && (
        <Card className="border border-coral/20 bg-coral/5 p-4 text-sm">
          <p className="font-semibold text-ink">{t.event.archivedTitle}</p>
          <p className="mt-1 text-body">
            {event.isFree ? t.event.archivedFree : t.event.archivedPaid}
          </p>
        </Card>
      )}

      <div className="grid items-start gap-5 sm:grid-cols-[12rem_minmax(0,1fr)] lg:grid-cols-[14rem_minmax(0,1fr)]">
        <Card className="w-44 overflow-hidden sm:w-48 lg:w-56">
          {event.coverImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              alt={t.event.posterAlt(event.title)}
              className="aspect-[4/3] w-full object-cover"
              src={event.coverImage}
            />
          ) : (
            <div className="relative aspect-[4/3] w-full">
              <TitlePoster title={event.title} />
            </div>
          )}
        </Card>

        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-ink">{event.title}</h1>
            <StatusBadge status={event.status} locale={locale} />
          </div>
          <p className="text-sm text-muted">
            {formatDateTime(event.startsAt, locale)} ·{' '}
            {event.isFree ? t.event.freeEvent : t.event.paidEvent}
          </p>
          <p className="text-sm text-body">{eventLocationLine(event)}</p>
          {event.shortDescription && (
            <p className="text-sm text-body">{event.shortDescription}</p>
          )}
        </div>
      </div>

      {editable ? (
        <section id="edit-event" className="scroll-mt-24">
          <h2 className="mb-3 text-lg font-bold text-ink">{t.event.editEvent}</h2>
          <EventForm
            mode="edit"
            locale={locale}
            eventId={event.id}
            initial={{
              title: event.title,
              shortDescription: event.shortDescription ?? '',
              description: event.description,
              category: event.category,
              address: event.address,
              city: event.city,
              startsAt: event.startsAt.toISOString().slice(0, 16),
              endsAt: event.endsAt.toISOString().slice(0, 16),
              eventType: event.isFree ? 'free' : 'paid',
              coverImage: event.coverImage,
              rules: event.rules ?? '',
              contactName: event.contactName ?? '',
              contactEmail: event.contactEmail ?? '',
              contactPhone: event.contactPhone ?? '',
            }}
          />
        </section>
      ) : null}

      {/* Deleting an event is the last thing anyone comes here to do, so it
          sits under the event rather than beside the ways to work on it. */}
      <div className="space-y-3 border-t border-black/10 pt-6 dark:border-white/10">
        {awaitingAdmin && (
          <Card className="p-4 text-sm">
            <p className="font-semibold text-ink">
              {t.event.deletePending(formatDateTime(lastDeletionRequest.createdAt, locale))}
            </p>
          </Card>
        )}

        {lastDeletionRequest?.status === 'DECLINED' && (
          <Card className="p-4 text-sm">
            <p className="text-body">
              {t.event.deleteDeclined}{' '}
              {lastDeletionRequest.adminNotes ??
                formatDateTime(lastDeletionRequest.createdAt, locale)}
            </p>
          </Card>
        )}

        {!awaitingAdmin && (
          <DeleteEventButton
            eventId={event.id}
            title={event.title}
            locale={locale}
            deletable={deletable}
            hint={deletable ? t.event.deleteHint : t.event.deleteRequestHint}
          />
        )}
      </div>
    </div>
  );
}
