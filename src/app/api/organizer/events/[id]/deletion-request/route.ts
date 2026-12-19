import { NextRequest, NextResponse } from 'next/server';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireOrganizer, requireEventOwnership } from '@/lib/authz';
import { requestEventDeletion } from '@/lib/organizer/event-deletion';
import { eventDeletionRequestSchema } from '@/lib/organizer/validation';

// "Delete event" from the organizer console. An event nobody has bought into is
// removed straight away; anything with tickets, orders or ledger rows behind it
// files a request for an admin to approve, because deleting it would erase
// financial history. The response says which of the two happened so the button
// can report it.
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await requireOrganizer();
    const event = await requireEventOwnership(params.id, user);

    const parsed = eventDeletionRequestSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) throw new ApiError(400, 'That reason is too long.');

    const outcome = await requestEventDeletion({
      eventId: event.id,
      userId: user.id,
      reason: parsed.data.reason || undefined,
    });

    return NextResponse.json({ ok: true, outcome });
  } catch (error) {
    return errorHandler(error);
  }
}
