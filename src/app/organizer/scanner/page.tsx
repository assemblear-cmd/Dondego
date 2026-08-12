import { getCurrentUser } from '@/lib/auth';
import { scannableEvents } from '@/lib/authz';
import { TicketScanner } from '@/components/organizer/TicketScanner';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

export default async function OrganizerScannerPage({
  searchParams,
}: {
  searchParams?: { eventId?: string };
}) {
  const user = (await getCurrentUser())!;
  const events = await scannableEvents(user);
  const locale = getLocale();
  const selectedEvent = events.find((event) => event.id === searchParams?.eventId);
  const scannerEvents = selectedEvent ? [selectedEvent] : events;

  return (
    <div>
      <TicketScanner
        locale={locale}
        events={scannerEvents.map((event) => ({
          id: event.id,
          title: event.title,
          startsAt: event.startsAt.toISOString(),
        }))}
        autoStart={Boolean(selectedEvent)}
        hideEventPicker={Boolean(selectedEvent)}
      />
    </div>
  );
}
