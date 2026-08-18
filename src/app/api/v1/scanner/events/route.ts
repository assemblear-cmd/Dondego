import { NextRequest, NextResponse } from 'next/server';
import { errorHandler } from '@/lib/api-error';
import { requireUser, scannableEvent, scannableEvents } from '@/lib/authz';

// Scanner event list. Any signed-in user may call it; the query itself
// returns only events the caller can scan (admin, event organizer, or active
// staff grant). Actual authorization for a scan is re-checked server-side in
// performScan.
//
// With `?eventId=` the caller already knows its door — the organizer console
// links straight into the scanner for one event — and the response narrows to
// that event alone, published or not, so the app can open the camera without
// a picker. An event the caller cannot scan comes back as an empty list, which
// the app reads as "this event is unavailable".
//
// `scannerEnabled` used to carry the paid-event / free-add-on rule. Check-in
// no longer depends on it, but the field stays in the response — shipped
// Android builds read it, and dropping it would break their event picker.

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser();
    const requestedId = req.nextUrl.searchParams.get('eventId');

    const events = requestedId
      ? [await scannableEvent(user, requestedId)].filter(
          (event): event is NonNullable<typeof event> => event !== null
        )
      : await scannableEvents(user);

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
