import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireAdmin } from '@/lib/authz';
import { permanentlyDeleteEvent } from '@/lib/admin/event-deletion';
import { requireOpenDeletionRequest } from '@/lib/organizer/event-deletion';
import { deletionRequestActionSchema } from '@/lib/organizer/validation';

// An admin's answer to an organizer who asked for an event with history to be
// erased. Approving runs the same hard delete the admin event page offers, so
// the request row goes with the event (its relation cascades) and there is
// nothing left to point at. Declining keeps the row as the organizer's answer.
export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const admin = await requireAdmin();

    const parsed = deletionRequestActionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, 'Invalid action.');
    const { action, notes } = parsed.data;

    const request = await requireOpenDeletionRequest(params.id);

    if (action === 'decline') {
      await prisma.eventDeletionRequest.update({
        where: { id: request.id },
        data: {
          status: 'DECLINED',
          adminNotes: notes || null,
          reviewedById: admin.id,
          resolvedAt: new Date(),
        },
      });
      return NextResponse.json({ ok: true, status: 'DECLINED' });
    }

    // Stamp the decision before the delete so an interrupted run leaves a
    // resolved request rather than an open one against a half-deleted event.
    await prisma.eventDeletionRequest.update({
      where: { id: request.id },
      data: {
        status: 'APPROVED',
        adminNotes: notes || null,
        reviewedById: admin.id,
        resolvedAt: new Date(),
      },
    });
    await permanentlyDeleteEvent(request.eventId);

    return NextResponse.json({ ok: true, status: 'APPROVED' });
  } catch (error) {
    return errorHandler(error);
  }
}
