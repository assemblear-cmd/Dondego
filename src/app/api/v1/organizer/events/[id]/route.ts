import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { errorHandler } from '@/lib/api-error';
import { requireOrganizer, requireEventOwnership } from '@/lib/authz';
import { eventFinance } from '@/lib/finance/ledger';
import { eventHasHistory } from '@/lib/organizer/event-deletion';
import { ARCHIVED_EVENT_STATUSES, isEventEditable } from '@/lib/event-status';
import { mobileOrganizerEvent } from '@/lib/mobile/organizer';

// One organizer event with everything the app's event screen needs: the raw
// fields the edit form prefills from, its ticket types, its scanner-access
// grants, and the ledger-derived counters. Ownership is enforced by
// requireEventOwnership (admins bypass, exactly as on the web).

export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await requireOrganizer();
    await requireEventOwnership(params.id, user);

    const event = await prisma.event.findUnique({
      where: { id: params.id },
      include: {
        ticketTypes: { orderBy: { id: 'asc' } },
        scannerAccesses: { orderBy: { createdAt: 'desc' } },
      },
    });
    // requireEventOwnership already 404s on a missing event; this narrows the
    // type for the compiler rather than guarding a reachable case.
    if (!event) throw new Error('Event vanished between ownership check and read.');

    const [finance, hasHistory] = await Promise.all([
      eventFinance(event.id),
      eventHasHistory(event.id),
    ]);

    return NextResponse.json({
      event: {
        ...mobileOrganizerEvent(event),
        shortDescription: event.shortDescription ?? '',
        description: event.description,
        category: event.category,
        venue: event.venue,
        address: event.address,
        city: event.city,
        rules: event.rules ?? '',
        contactName: event.contactName ?? '',
        contactEmail: event.contactEmail ?? '',
        contactPhone: event.contactPhone ?? '',
        moderationNotes: event.moderationNotes ?? null,
        completedAt: event.completedAt?.toISOString() ?? null,
        isPublished: event.isPublished,
        // The app mirrors the web's affordances rather than re-deriving them:
        // submit only while editable, delete only with no attached history.
        submittable: isEventEditable(event.status),
        deletable: !hasHistory,
        archived: ARCHIVED_EVENT_STATUSES.includes(event.status),
      },
      finance,
      ticketTypes: event.ticketTypes.map((type) => ({
        id: type.id,
        name: type.name,
        description: type.description ?? '',
        priceClp: type.priceCents,
        currency: type.currency,
        quantity: type.quantity,
        sold: type.sold,
        perOrderLimit: type.perOrderLimit,
        salesStartAt: type.salesStartAt?.toISOString() ?? null,
        salesEndAt: type.salesEndAt?.toISOString() ?? null,
        status: type.status,
      })),
      scannerAccess: event.scannerAccesses.map((grant) => ({
        id: grant.id,
        email: grant.email,
        status: grant.status,
        createdAt: grant.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return errorHandler(error);
  }
}
