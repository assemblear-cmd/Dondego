import { EventForm } from '@/components/organizer/EventForm';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

export default async function NewOrganizerEventPage() {
  const locale = await getLocale();
  const t = getOrganizerCopy(locale);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-ink">{t.form.createTitle}</h1>
      <p className="text-sm text-muted">{t.form.createIntro}</p>
      <EventForm mode="create" locale={locale} />
    </div>
  );
}
