import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';
import { eventLocationLine } from '@/lib/event-display';
import { isEventEditable } from '@/lib/event-status';
import { formatDateTime } from '@/lib/format';
import { eventFinance } from '@/lib/finance/ledger';
import { formatMoney } from '@/lib/money';
import { Card, TitlePoster } from '@/components/ui';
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
    { suffix: 'promotion', label: t.event.tabPromotion },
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
  const deletable = !(await eventHasHistory(event.id));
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

      <div className="flex flex-wrap gap-2">
        {subNav(event.isFree, t).map((item) => (
          <Link
            key={item.suffix}
            href={`/organizer/events/${event.id}/${item.suffix}`}
            className="rounded border border-black/10 px-3 py-1.5 text-sm font-semibold text-body no-underline transition hover:border-coral hover:text-coral dark:border-white/15"
          >
            {item.label}
          </Link>
        ))}
        {event.status === 'PUBLISHED' && (
          <Link
            href={`/events/${event.id}`}
            className="rounded border border-black/10 px-3 py-1.5 text-sm font-semibold text-body no-underline transition hover:border-coral hover:text-coral dark:border-white/15"
          >
            {t.event.publicPage}
          </Link>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Card className="p-4">
            <p className="text-lg font-bold text-ink">{event.ticketTypes.length}</p>
            <p className="text-xs text-muted">{t.event.ticketTypes}</p>
          </Card>
          <Card className="p-4">
            <p className="text-lg font-bold text-ink">{sold}</p>
            <p className="text-xs text-muted">{t.event.ticketsSold}</p>
          </Card>
          <Card className="p-4">
            <p className="text-lg font-bold text-ink">{finance.checkedInTickets}</p>
            <p className="text-xs text-muted">{t.event.checkedIn}</p>
          </Card>
          {!event.isFree && (
            <>
              <Card className="p-4">
                <p className="text-lg font-bold text-ink">{formatMoney(finance.grossClp)}</p>
                <p className="text-xs text-muted">{t.event.revenue}</p>
              </Card>
              <Card className="p-4">
                <p className="text-lg font-bold text-ink">{formatMoney(finance.netClp)}</p>
                <p className="text-xs text-muted">{t.event.organizerNet}</p>
              </Card>
            </>
          )}
          <Card className="p-4">
            <p className="text-lg font-bold text-ink">{t.event.scannerEnabled}</p>
            <p className="text-xs text-muted">{t.event.scanner}</p>
          </Card>
        </div>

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
          <div className="space-y-1 p-4 text-sm">
            <p className="font-semibold text-ink">{t.event.archiveTitle}</p>
            <p className="text-muted">
              {event.completedAt
                ? t.event.completedOn(formatDateTime(event.completedAt, locale))
                : t.event.completedAutomatically}
            </p>
            {!event.isFree && (
              <p className="text-muted">
                {t.event.availableForPayout(formatMoney(finance.availableClp))}
              </p>
            )}
          </div>
        </Card>
      </div>

      {editable ? (
        <section>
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
      ) : (
        <Card className="p-4 text-sm text-muted">{t.event.editLocked}</Card>
      )}

      <Card className="p-4">
        <p className="text-sm font-semibold text-ink">{t.event.deleteTitle}</p>
        {deletable ? (
          <>
            <p className="mb-3 mt-1 text-sm text-muted">{t.event.deleteHint}</p>
            <DeleteEventButton eventId={event.id} title={event.title} locale={locale} />
          </>
        ) : (
          <p className="mt-1 text-sm text-muted">{t.event.deleteBlocked}</p>
        )}
      </Card>
    </div>
  );
}
