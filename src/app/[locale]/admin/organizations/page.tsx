import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { Card } from '@/components/ui';
import { VerificationReviewActions } from '@/components/admin/VerificationReviewActions';
import { formatDateTime } from '@/lib/format';
import { requireAdminPage } from '@/lib/admin/guard';

// Blue-check moderation queue. Admin access is enforced by the admin layout.
// Pending applications first — those are the ones that need a decision — then
// recent history, so a past decision can be looked up.

export const dynamic = 'force-dynamic';

const REQUEST_FIELDS = {
  id: true,
  fullName: true,
  message: true,
  contactEmail: true,
  contactPhone: true,
  documentName: true,
  documentPath: true,
  status: true,
  adminNotes: true,
  createdAt: true,
  reviewedAt: true,
  organization: { select: { name: true, slug: true, verificationStatus: true } },
  submittedBy: { select: { email: true } },
} as const;

export default async function AdminOrganizationsPage() {
  await requireAdminPage();

  const [pending, decided] = await Promise.all([
    prisma.organizationVerificationRequest.findMany({
      where: { status: 'PENDING' },
      select: REQUEST_FIELDS,
      orderBy: { createdAt: 'asc' },
    }),
    prisma.organizationVerificationRequest.findMany({
      where: { status: { not: 'PENDING' } },
      select: REQUEST_FIELDS,
      orderBy: { reviewedAt: 'desc' },
      take: 25,
    }),
  ]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-ink">Organization verification</h1>
        <p className="mt-1 text-body">
          Approving an application grants the blue check on the organization&apos;s public page and
          on every event it publishes.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-ink">Pending ({pending.length})</h2>
        {pending.length === 0 ? (
          <Card className="p-8 text-center text-muted">Nothing waiting for review.</Card>
        ) : (
          pending.map((request) => (
            <Card key={request.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Link
                  href={`/organizations/${request.organization.slug}`}
                  className="font-bold text-ink no-underline hover:text-coral"
                >
                  {request.organization.name}
                </Link>
                <span className="text-sm text-muted">{formatDateTime(request.createdAt)}</span>
              </div>

              <dl className="grid gap-1 text-sm text-body sm:grid-cols-2">
                <div>
                  <dt className="inline font-semibold">Applicant: </dt>
                  <dd className="inline">{request.fullName}</dd>
                </div>
                <div>
                  <dt className="inline font-semibold">Account: </dt>
                  <dd className="inline">{request.submittedBy.email}</dd>
                </div>
                <div>
                  <dt className="inline font-semibold">Contact email: </dt>
                  <dd className="inline">{request.contactEmail}</dd>
                </div>
                {request.contactPhone && (
                  <div>
                    <dt className="inline font-semibold">Phone: </dt>
                    <dd className="inline">{request.contactPhone}</dd>
                  </div>
                )}
              </dl>

              <p className="whitespace-pre-line text-sm text-body">{request.message}</p>

              {request.documentPath && (
                <a
                  href={`/api/organizer/organization/verification/${request.id}/document`}
                  className="inline-block text-sm font-semibold text-coral no-underline hover:underline"
                >
                  📎 {request.documentName ?? 'Supporting document'}
                </a>
              )}

              <VerificationReviewActions requestId={request.id} />
            </Card>
          ))
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-ink">Recently decided</h2>
        {decided.length === 0 ? (
          <Card className="p-8 text-center text-muted">No decisions yet.</Card>
        ) : (
          decided.map((request) => (
            <Card key={request.id} className="space-y-1 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold text-ink">{request.organization.name}</span>
                <span className="text-sm text-muted">
                  {request.status} · {request.reviewedAt ? formatDateTime(request.reviewedAt) : '—'}
                </span>
              </div>
              <p className="text-sm text-muted">{request.fullName}</p>
              {request.adminNotes && <p className="text-sm text-body">{request.adminNotes}</p>}
            </Card>
          ))
        )}
      </section>
    </div>
  );
}
