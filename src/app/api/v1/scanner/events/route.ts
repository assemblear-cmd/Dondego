import { NextResponse } from 'next/server';
import { errorHandler } from '@/lib/api-error';
import { requireUser, scannableEvents } from '@/lib/authz';

// Scanner event picker. Any signed-in user may call it; the query itself
// returns only events the caller can scan (admin, event organizer, or active
// staff grant). Actual authorization for a scan is re-checked server-side in
// performScan.
//
// `scannerEnabled` used to carry the paid-event / free-add-on rule. Check-in
// no longer depends on it, but the field stays in the response — shipped
// Android builds read it, and dropping it would break their event picker.

export async function GET() {
  try {
    const user = await requireUser();
    const events = await scannableEvents(user);

    return NextResponse.json({
      events: events.map((event) => ({
        id: event.id,
        title: event.title,
        startsAt: event.startsAt.toISOString(),
        isFree: event.isFree,
        coverImage: event.coverImage,
        scannerEnabled: true,
      })),
    });
  } catch (error) {
    return errorHandler(error);
  }
}
