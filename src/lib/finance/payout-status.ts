import type { PayoutStatus, Prisma } from '@prisma/client';

// The admin's moves on a payout request, and where each may start from.
//
// A move is one conditional UPDATE: the row only changes if its status is
// still one the move may start from when the update reaches it. Two moves on
// the same payout at the same moment — two admins, or an admin and the
// organizer cancelling — are then settled by Postgres: the second waits for
// the first to commit, re-reads the row, and matches nothing. Reading the
// status first and writing it later would let both through, and with them
// both ledger postings.

export type PayoutAction = 'start_review' | 'approve' | 'reject' | 'mark_paid';

export const PAYOUT_MOVES: Record<PayoutAction, { from: PayoutStatus[]; to: PayoutStatus }> = {
  start_review: { from: ['PENDING'], to: 'IN_REVIEW' },
  approve: { from: ['PENDING', 'IN_REVIEW'], to: 'APPROVED' },
  reject: { from: ['PENDING', 'IN_REVIEW', 'APPROVED'], to: 'REJECTED' },
  mark_paid: { from: ['APPROVED', 'PROCESSING'], to: 'PAID' },
};

/** Whether `action` may start from `status`, as far as the caller last saw. */
export function canMovePayout(action: PayoutAction, status: PayoutStatus): boolean {
  return PAYOUT_MOVES[action].from.includes(status);
}

/**
 * Applies `action` to the payout if it is still in a status the action may
 * start from, and returns whether it did. Call it inside the transaction that
 * posts the matching ledger entries, and post them only when it returns true.
 */
export async function movePayout(
  tx: Pick<Prisma.TransactionClient, 'payoutRequest'>,
  payoutId: string,
  action: PayoutAction,
  data: Omit<Prisma.PayoutRequestUncheckedUpdateManyInput, 'status' | 'id'> = {}
): Promise<boolean> {
  const move = PAYOUT_MOVES[action];
  const moved = await tx.payoutRequest.updateMany({
    where: { id: payoutId, status: { in: move.from } },
    data: { ...data, status: move.to },
  });
  return moved.count === 1;
}
