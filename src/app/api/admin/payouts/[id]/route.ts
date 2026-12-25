import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireAdmin } from '@/lib/authz';
import { payoutActionSchema } from '@/lib/organizer/validation';
import { postPayoutPaid, postPayoutRelease } from '@/lib/finance/ledger';
import { canMovePayout, movePayout, type PayoutAction } from '@/lib/finance/payout-status';

const ACTION_VERBS: Record<PayoutAction, string> = {
  start_review: 'review',
  approve: 'approve',
  reject: 'reject',
  mark_paid: 'mark as paid',
};

// Admin payout moderation: approve / reject / mark as paid (manual transfer).
// TODO: Stripe Connect automated payouts as a future extension.

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const admin = await requireAdmin();

    const parsed = payoutActionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, 'Invalid action.');
    const { action, notes } = parsed.data;

    const payout = await prisma.payoutRequest.findUnique({ where: { id: params.id } });
    if (!payout) throw new ApiError(404, 'Payout request not found.');

    const ledgerInput = {
      payoutRequestId: payout.id,
      organizerId: payout.organizerId,
      eventId: payout.eventId,
      amountClp: payout.amountClp,
    };

    if (!canMovePayout(action, payout.status)) {
      throw new ApiError(400, `Cannot ${ACTION_VERBS[action]} a payout in status ${payout.status}.`);
    }

    // The check above reads a snapshot. The move itself is conditional on the
    // status still allowing it, so a second admin — or the organizer
    // cancelling — acting at the same moment cannot apply a second transition
    // or post a second set of ledger entries; whoever comes second gets a 409.
    await prisma.$transaction(async (tx) => {
      const moved = await movePayout(tx, payout.id, action, {
        reviewedById: admin.id,
        adminNotes: notes || null,
        ...(action === 'mark_paid' ? { paidAt: new Date() } : {}),
      });
      if (!moved) {
        throw new ApiError(
          409,
          'This payout changed while you were looking at it. Reload the page and try again.'
        );
      }

      if (action === 'reject') {
        // Return the held amount to the organizer's available balance.
        await postPayoutRelease(tx, ledgerInput);
      }
      if (action === 'mark_paid') {
        await postPayoutPaid(tx, ledgerInput);
      }
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorHandler(error);
  }
}
