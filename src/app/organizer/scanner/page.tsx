import { getCurrentUser } from '@/lib/auth';
import { scannableEvents } from '@/lib/authz';
import { TicketScanner } from '@/components/organizer/TicketScanner';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

export default async function OrganizerScannerPage() {
  const user = (await getCurrentUser())!;
  const events = await scannableEvents(user);
  const locale = getLocale();
  const t = getDictionary(locale).organizer.scanner;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-ink">{t.title}</h1>
      <p className="text-sm text-muted">{t.intro}</p>
      <TicketScanner
        locale={locale}
        copy={t}
        events={events.map((event) => ({
          id: event.id,
          title: event.title,
          startsAt: event.startsAt.toISOString(),
        }))}
      />
    </div>
  );
}
