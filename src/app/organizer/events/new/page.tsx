import { EventForm } from '@/components/organizer/EventForm';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

export default function NewOrganizerEventPage() {
  const locale = getLocale();
  const dict = getDictionary(locale).organizer;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-ink">{dict.newEvent.title}</h1>
      <p className="text-sm text-muted">{dict.newEvent.intro}</p>
      <EventForm mode="create" locale={locale} copy={dict.form} />
    </div>
  );
}
