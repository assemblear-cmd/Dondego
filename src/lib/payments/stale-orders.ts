import type Stripe from 'stripe';
import { prisma } from '@/lib/prisma';
import { getStripe } from '@/lib/payments/stripe';
import { cancelPendingPayment, loadPaymentForCancel } from '@/lib/payments/finalize';

// Orders left PENDING after their checkout is long over.
//
// Normally Stripe's `checkout.session.expired` webhook cancels an unpaid order
// and frees its seats. If that delivery never arrives, the order holds its
// seats for ever. This sweep is the backstop: it looks at payments still
// PENDING well after any Checkout session could have run (they last 31
// minutes), asks Stripe what became of each session, and cancels only those
// Stripe has given up on.
//
// A session Stripe reports as `complete` is never touched, paid or not: an
// unpaid complete session is a delayed payment method still clearing, and its
// own webhook decides how it ends. An `open` session is left to expire on its
// own. A payment whose session cannot be read this time is retried next run.

export const STALE_PAYMENT_HOURS = 2;
export const STALE_PAYMENT_BATCH = 50;

export type SessionSnapshot = Pick<Stripe.Checkout.Session, 'status' | 'payment_status'>;

/**
 * What to do with a long-pending payment given its Checkout session, or with
 * `null` when it never got one (the session failed to start).
 */
export function staleSessionVerdict(session: SessionSnapshot | null): 'cancel' | 'keep' {
  if (session === null) return 'cancel';
  return session.status === 'expired' ? 'cancel' : 'keep';
}

export type StaleSweepResult = { checked: number; cancelled: number; kept: number; skipped: number };

type RetrieveSession = (sessionId: string) => Promise<SessionSnapshot | null>;

/** Stripe's answer for a session, or null when Stripe has no such session. */
async function retrieveFromStripe(sessionId: string): Promise<SessionSnapshot | null> {
  try {
    return await getStripe().checkout.sessions.retrieve(sessionId);
  } catch (error) {
    if ((error as { code?: string }).code === 'resource_missing') return null;
    throw error;
  }
}

export async function expireStalePayments(
  options: {
    now?: Date;
    olderThanHours?: number;
    limit?: number;
    retrieveSession?: RetrieveSession;
  } = {}
): Promise<StaleSweepResult> {
  const now = options.now ?? new Date();
  const hours = options.olderThanHours ?? STALE_PAYMENT_HOURS;
  const retrieveSession = options.retrieveSession ?? retrieveFromStripe;
  const cutoff = new Date(now.getTime() - hours * 60 * 60 * 1000);

  const stale = await prisma.payment.findMany({
    where: { status: 'PENDING', createdAt: { lt: cutoff } },
    select: { id: true, providerSessionId: true },
    orderBy: { createdAt: 'asc' },
    take: options.limit ?? STALE_PAYMENT_BATCH,
  });

  const result: StaleSweepResult = { checked: stale.length, cancelled: 0, kept: 0, skipped: 0 };
  for (const { id, providerSessionId } of stale) {
    let session: SessionSnapshot | null = null;
    if (providerSessionId) {
      try {
        session = await retrieveSession(providerSessionId);
      } catch (error) {
        console.error(`[stale-orders] Could not read session for payment ${id}:`, error);
        result.skipped += 1;
        continue;
      }
    }

    if (staleSessionVerdict(session) === 'keep') {
      result.kept += 1;
      continue;
    }

    const payment = await loadPaymentForCancel(id);
    if (payment && (await cancelPendingPayment(payment, 'CANCELLED'))) {
      result.cancelled += 1;
    } else {
      // Completed or cancelled by a webhook between the query and now.
      result.kept += 1;
    }
  }
  return result;
}
