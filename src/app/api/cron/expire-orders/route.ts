import { NextRequest, NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/cron-auth';
import { expireStalePayments } from '@/lib/payments/stale-orders';

// Protected cron target: cancels orders whose Checkout session Stripe has
// expired but whose expiry webhook never arrived, and frees what they held
// (src/lib/payments/stale-orders.ts). Safe to run as often as wanted.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const startedAt = new Date().toISOString();
    const result = await expireStalePayments();
    return NextResponse.json({ startedAt, finishedAt: new Date().toISOString(), result });
  } catch (error) {
    console.error('Stale order sweep failed:', error);
    return NextResponse.json({ error: 'Stale order sweep failed.' }, { status: 500 });
  }
}
