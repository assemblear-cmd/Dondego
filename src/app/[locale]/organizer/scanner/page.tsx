import { notFound } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { scannableEvent, scannableEvents } from '@/lib/authz';
import { TicketScanner } from '@/components/organizer/TicketScanner';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

export default async function OrganizerScannerPage(props: {
  searchParams?: Promise<{ eventId?: string }>;
}) {
  const searchParams = await props.searchParams;
  const user = (await getCurrentUser())!;
  const locale = await getLocale();
  const requestedId = searchParams?.eventId;

  // Linked from a single event's console: the door is already chosen, so the
  // camera opens on it straight away. A requested event the caller cannot scan
  // is a 404 rather than a quiet fall-back to the picker — landing on someone
  // else's event list is the one answer that reads as a bug.
  if (requestedId) {
    const event = await scannableEvent(user, requestedId);
    if (!event) notFound();

    return (
      <div>
        <TicketScanner
          locale={locale}
          events={[
            { id: event.id, title: event.title, startsAt: event.startsAt.toISOString() },
          ]}
          autoStart
          hideEventPicker
        />
      </div>
    );
  }

  const events = await scannableEvents(user);

  return (
    <div>
      <TicketScanner
        locale={locale}
        events={events.map((event) => ({
          id: event.id,
          title: event.title,
          startsAt: event.startsAt.toISOString(),
        }))}
      />
    </div>
  );
}
