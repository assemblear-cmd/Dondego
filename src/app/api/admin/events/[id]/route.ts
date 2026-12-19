import { NextRequest, NextResponse } from 'next/server';
import { errorHandler } from '@/lib/api-error';
import { permanentlyDeleteEvent } from '@/lib/admin/event-deletion';
import { requireAdmin } from '@/lib/authz';

// Hard deletion is deliberately separate from organizer deletion. An admin can
// erase the event's complete operational and financial history; organizers
// remain unable to delete events that have activity attached.
export async function DELETE(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    await requireAdmin();
    await permanentlyDeleteEvent(params.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorHandler(error);
  }
}
