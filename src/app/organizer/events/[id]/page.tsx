import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';
import { eventLocationLine } from '@/lib/event-display';
import { isEventEditable } from '@/lib/event-status';
import { formatDateTime } from '@/lib/format';
import { eventFinance } from '@/lib/finance/ledger';
import { Card, LinkButton, TitlePoster } from '@/components/ui';
import { eventHasHistory } from '@/lib/organizer/event-deletion';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { SubmitEventButton } from '@/components/organizer/SubmitEventButton';
import { DeleteEventButton } from '@/components/organizer/DeleteEventButton';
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

export default async function OrganizerEventPage({ params }: { params: { id: string } }) {
  const user = (await getCurrentUser())!;
  const locale = getLocale();
  const t = getOrganizerCopy(locale);

  const event = await prisma.event.findUnique({
    where: { id: params.id },
    include: { ticketTypes: true },
  });
  if (!event || (!isAdmin(user) && event.organizerId !== user.id)) notFound();

  const finance = await eventFinance(event.id);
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
  const sold = event.ticketTypes.reduce((sum, tt) => sum + tt.sold, 0);
  const archived = ['ARCHIVED', 'CANCELLED', 'COMPLETED'].includes(event.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold text-ink">{event.title}</h1>
          <p className="mt-1 text-sm text-muted">
            {formatDateTime(event.startsAt, locale)} · {eventLocationLine(event)} ·{' '}
            {event.isFree ? t.event.freeEvent : t.event.paidEvent}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={event.status} locale={locale} />
          {editable && <SubmitEventButton eventId={event.id} locale={locale} />}
        </div>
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
        <div className="w-44 sm:w-48 lg:w-56">
          <Card className="overflow-hidden">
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
          <LinkButton
            href={`/organizer/scanner?eventId=${encodeURIComponent(event.id)}`}
            variant="secondary"
            size="sm"
            className="mt-2 w-full"
          >
            {t.event.scanner}
          </LinkButton>
        </div>

        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap gap-2">
            {editable && (
              <Link
                href="#edit-event"
                className="rounded border border-black/10 px-3 py-1.5 text-sm font-semibold text-body no-underline transition hover:border-coral hover:text-coral dark:border-white/15"
              >
                {t.event.editEvent}
              </Link>
            )}
            {subNav(event.isFree, t).map((item) => (
              <Link
                key={item.suffix}
                href={`/organizer/events/${event.id}/${item.suffix}`}
                className="rounded border border-black/10 px-3 py-1.5 text-sm font-semibold text-body no-underline transition hover:border-coral hover:text-coral dark:border-white/15"
              >
                {item.label}
              </Link>
            ))}
            {/* Always available: even on a published event the owner's own
                visit shows organizer controls instead of the buy widget, so
                this is the only way to see the outsider's page. */}
            <Link
              href={`/events/${event.id}/preview`}
              className="rounded border border-black/10 px-3 py-1.5 text-sm font-semibold text-body no-underline transition hover:border-coral hover:text-coral dark:border-white/15"
            >
              {t.event.previewPage}
            </Link>
            {event.status === 'PUBLISHED' && (
              <Link
                href={`/events/${event.id}`}
                className="rounded border border-black/10 px-3 py-1.5 text-sm font-semibold text-body no-underline transition hover:border-coral hover:text-coral dark:border-white/15"
              >
                {t.event.publicPage}
              </Link>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Card className="p-4">
              <p className="text-lg font-bold text-ink">{sold}</p>
              <p className="text-xs text-muted">{t.event.ticketsSold}</p>
            </Card>
            <Card className="p-4">
              <p className="text-lg font-bold text-ink">{finance.checkedInTickets}</p>
              <p className="text-xs text-muted">{t.event.checkedIn}</p>
            </Card>
          </div>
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

      <Card className="p-4">
        <p className="text-sm font-semibold text-ink">{t.event.deleteTitle}</p>
        <p className="mb-3 mt-1 text-sm text-muted">
          {deletable ? t.event.deleteHint : t.event.deleteRequestHint}
        </p>

        {lastDeletionRequest?.status === 'DECLINED' && (
          <p className="mb-3 text-sm text-body">
            {t.event.deleteDeclined}{' '}
            {lastDeletionRequest.adminNotes ?? formatDateTime(lastDeletionRequest.createdAt, locale)}
          </p>
        )}

        {awaitingAdmin ? (
          <p className="text-sm font-semibold text-ink">
            {t.event.deletePending(formatDateTime(lastDeletionRequest.createdAt, locale))}
          </p>
        ) : (
          <DeleteEventButton
            eventId={event.id}
            title={event.title}
            locale={locale}
            deletable={deletable}
          />
        )}
      </Card>
    </div>
  );
}
