import { NextResponse } from 'next/server';
import { errorHandler } from '@/lib/api-error';
import { requireOrganizer, requireEventOwnership } from '@/lib/authz';
import { submitEventForReview } from '@/lib/organizer/publish';

// Sends a DRAFT (or fixed-up REJECTED) event to admin moderation.

export async function POST(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await requireOrganizer();
    const event = await requireEventOwnership(params.id, user);

    await submitEventForReview(event, user.id);

    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorHandler(error);
  }
}
