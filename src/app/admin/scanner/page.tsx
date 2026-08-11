import { getCurrentUser } from '@/lib/auth';
import { scannableEvents } from '@/lib/authz';
import { TicketScanner } from '@/components/organizer/TicketScanner';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

// Admin scanner mode: admins can scan tickets for any approved/published/
// completed event (scannableEvents returns all of them for admins).
export default async function AdminScannerPage() {
  const user = (await getCurrentUser())!;
  const events = await scannableEvents(user);
  const locale = getLocale();
  const dict = getDictionary(locale);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-ink">{dict.admin.scanner.title}</h1>
      <TicketScanner
        locale={locale}
        copy={dict.organizer.scanner}
        events={events.map((event) => ({
          id: event.id,
          title: event.title,
          startsAt: event.startsAt.toISOString(),
        }))}
      />
    </div>
  );
}
