import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';
import { isEventEditable } from '@/lib/event-status';
import { formatDateTime } from '@/lib/format';
import { eventFinance } from '@/lib/finance/ledger';
import { Card } from '@/components/ui';
import { eventHasHistory } from '@/lib/organizer/event-deletion';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { EventPosterThumb } from '@/components/organizer/EventPosterThumb';
import { EventConsoleHeader } from '@/components/organizer/EventConsoleHeader';
import { AttendanceStats } from '@/components/organizer/AttendanceStats';
import { SubmitEventButton } from '@/components/organizer/SubmitEventButton';
import { DeleteEventButton } from '@/components/organizer/DeleteEventButton';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

/** One outlined, full-width action — the app's row of `OutlinedButton`s. */
const ACTION =
  'flex w-full items-center justify-center rounded-md border border-ink/20 bg-card px-4 py-2.5 text-sm font-semibold text-ink no-underline transition hover:border-coral hover:text-coral';

/**
 * The Overview tab, in the app's order: the event line with its status, the
 * two attendance tiles, the action buttons, and the delete block last. Editing
 * opens its own page the way the app opens the form as its own screen, so this
 * tab stays the short summary it is on a phone.
 */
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
    <div className="space-y-4">
      <EventConsoleHeader
        eventId={event.id}
        title={event.title}
        isFree={event.isFree}
        active="overview"
        locale={locale}
      />

      <div className="flex items-center gap-3">
        <EventPosterThumb
          eventId={event.id}
          title={event.title}
          coverImage={event.coverImage}
          shape="square"
        />
        <div className="min-w-0 flex-1">
          {/* Wraps rather than truncates: cutting this line hides the time,
              which is the one thing an organizer checks here. */}
          <p className="text-sm font-semibold text-ink">
            {formatDateTime(event.startsAt, locale)}
          </p>
          <p className="text-sm text-muted">
            {event.isFree ? t.event.freeEvent : t.event.paidEvent}
          </p>
        </div>
        <StatusBadge status={event.status} locale={locale} />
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

      <AttendanceStats
        eventId={event.id}
        locale={locale}
        registrationsLabel={event.isFree ? t.event.registrations : t.event.ticketsSold}
        checkedInLabel={t.event.checkedIn}
        registrations={sold}
        checkedIn={finance.checkedInTickets}
      />

      <div className="space-y-2">
        {editable ? (
          <Link href={`/organizer/events/${event.id}/edit`} className={ACTION}>
            {t.event.editEvent}
          </Link>
        ) : (
          <p className="text-sm text-muted">{t.event.editLocked}</p>
        )}

        <div className="flex gap-2">
          <Link
            href={`/organizer/scanner?eventId=${encodeURIComponent(event.id)}`}
            className={ACTION}
          >
            {t.event.scanTickets}
          </Link>
          {!event.isFree && (
            <Link href={`/organizer/events/${event.id}/finance`} className={ACTION}>
              {t.event.tabFinance}
            </Link>
          )}
        </div>

        {editable && <SubmitEventButton eventId={event.id} locale={locale} />}

        {event.status === 'PUBLISHED' && (
          <Link
            href={`/events/${event.id}`}
            className="inline-block pt-1 text-sm font-semibold text-coral"
          >
            {t.event.publicPage}
          </Link>
        )}
      </div>

      <div className="pt-2">
        <h2 className="mb-2 text-base font-bold text-ink">{t.event.deleteTitle}</h2>
        {deletable ? (
          <>
            <p className="mb-3 text-sm text-muted">{t.event.deleteHint}</p>
            <DeleteEventButton eventId={event.id} title={event.title} locale={locale} />
          </>
        ) : (
          <Card className="p-4 text-sm text-muted">{t.event.deleteBlocked}</Card>
        )}
      </div>
    </div>
  );
}
