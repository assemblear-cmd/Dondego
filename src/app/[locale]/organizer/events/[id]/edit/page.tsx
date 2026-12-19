import { notFound, redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';
import { isEventEditable } from '@/lib/event-status';
import { EventConsoleHeader } from '@/components/organizer/EventConsoleHeader';
import { EventForm } from '@/components/organizer/EventForm';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

/**
 * The event form on its own page, the way the app opens it as its own screen.
 * Editing closes once the event is in moderation, and the API enforces that
 * too — this only keeps the locked form from being opened at all.
 */
export default async function OrganizerEventEditPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = (await getCurrentUser())!;
  const locale = await getLocale();
  const t = getOrganizerCopy(locale);

  const event = await prisma.event.findUnique({ where: { id: params.id } });
  if (!event || (!isAdmin(user) && event.organizerId !== user.id)) notFound();
  if (!isEventEditable(event.status)) redirect(`/organizer/events/${event.id}`);

  return (
    <div className="space-y-4">
      <EventConsoleHeader
        eventId={event.id}
        title={event.title}
        isFree={event.isFree}
        active="overview"
        locale={locale}
      />

      <h2 className="text-lg font-bold text-ink">{t.event.editEvent}</h2>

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
    </div>
  );
}
