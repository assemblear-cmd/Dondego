// Pure blue-check state rules, shared by the organizer console, the admin
// queue and the public pages. No Prisma and no I/O here, so every rule below is
// unit-tested (tests/unit/organizations.test.ts) and both the button that opens
// the request dialog and the route that accepts it decide from the same code.

export type OrganizationVerificationStatus =
  | 'UNVERIFIED'
  | 'PENDING'
  | 'VERIFIED'
  | 'REJECTED';

export type VerificationDecision = 'approve' | 'reject';

/**
 * Whether the organizer may open a new application.
 *
 * PENDING is blocked because a second application would make the admin queue
 * ambiguous; VERIFIED because there is nothing left to ask for. A REJECTED page
 * may always try again — the usual reason for a rejection is a missing
 * document, and re-applying is exactly the fix.
 */
export function canSubmitVerification(status: OrganizationVerificationStatus): boolean {
  return status === 'UNVERIFIED' || status === 'REJECTED';
}

/** What the badge next to the organization's avatar draws. */
export type VerificationBadgeState = 'verified' | 'pending' | 'none';

export function verificationBadgeState(
  status: OrganizationVerificationStatus
): VerificationBadgeState {
  if (status === 'VERIFIED') return 'verified';
  if (status === 'PENDING') return 'pending';
  return 'none';
}

/** The organization's status once an admin decides on its open request. */
export function statusAfterDecision(
  decision: VerificationDecision
): Extract<OrganizationVerificationStatus, 'VERIFIED' | 'REJECTED'> {
  return decision === 'approve' ? 'VERIFIED' : 'REJECTED';
}
