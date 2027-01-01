import { NextResponse } from 'next/server';
import { errorHandler } from '@/lib/api-error';
import { requireAdmin } from '@/lib/authz';
import { connectStoryPhone, disconnectStoryPhone } from '@/lib/instagram/story-phone';

// Connects and disconnects the phone that publishes Instagram stories. The key
// in the answer is shown once and kept only as a hash.

export async function POST() {
  try {
    await requireAdmin();
    return NextResponse.json(
      { token: await connectStoryPhone() },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return errorHandler(error);
  }
}

export async function DELETE() {
  try {
    await requireAdmin();
    await disconnectStoryPhone();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorHandler(error);
  }
}
