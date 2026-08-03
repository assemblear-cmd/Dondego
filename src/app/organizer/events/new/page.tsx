import { EventForm } from '@/components/organizer/EventForm';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

export default function NewOrganizerEventPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-ink">Create event</h1>
      <p className="text-sm text-muted">
        The name is enough to publish. Add a description, schedule, tickets, a poster or house
        rules if you have them — each block is optional, and you can fill them in later.
      </p>
      <EventForm mode="create" locale={getLocale()} />
    </div>
  );
}
