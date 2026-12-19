import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';
import { isEventEditable } from '@/lib/event-status';
import { TicketTypeManager } from '@/components/organizer/TicketTypeManager';
import { EventConsoleHeader } from '@/components/organizer/EventConsoleHeader';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

export default async function OrganizerTicketsPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = (await getCurrentUser())!;
  const locale = await getLocale();
  const t = getOrganizerCopy(locale);

  const event = await prisma.event.findUnique({
    where: { id: params.id },
    include: { ticketTypes: { orderBy: { id: 'asc' } } },
  });
  if (!event || (!isAdmin(user) && event.organizerId !== user.id)) notFound();

  return (
    <div className="space-y-4">
      <EventConsoleHeader
        eventId={event.id}
        title={event.title}
        isFree={event.isFree}
        active="tickets"
        locale={locale}
      />

      {event.isFree && <p className="text-sm text-muted">{t.eventTickets.freeNote}</p>}

      <TicketTypeManager
        eventId={event.id}
        locale={locale}
        isFree={event.isFree}
        editable={isEventEditable(event.status)}
        ticketTypes={event.ticketTypes.map((tt) => ({
          id: tt.id,
          name: tt.name,
          description: tt.description ?? '',
          price: tt.priceCents,
          currency: tt.currency,
          quantity: tt.quantity,
          sold: tt.sold,
          perOrderLimit: tt.perOrderLimit,
          salesStartAt: tt.salesStartAt ? tt.salesStartAt.toISOString().slice(0, 16) : '',
          salesEndAt: tt.salesEndAt ? tt.salesEndAt.toISOString().slice(0, 16) : '',
          status: tt.status,
        }))}
      />
    </div>
  );
}
