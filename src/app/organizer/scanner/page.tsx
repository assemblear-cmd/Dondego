import { getCurrentUser } from '@/lib/auth';
import { scannableEvents } from '@/lib/authz';
import { TicketScanner } from '@/components/organizer/TicketScanner';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

export default async function OrganizerScannerPage() {
  const user = (await getCurrentUser())!;
  const events = await scannableEvents(user);
  const locale = getLocale();
  const t = getOrganizerCopy(locale);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-ink">{t.scanner.title}</h1>
      <p className="text-sm text-muted">{t.scanner.intro}</p>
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
