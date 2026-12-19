import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { formatDateTime } from '@/lib/format';
import { Card } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { DeletionRequestActions } from '@/components/admin/DeletionRequestActions';
import { requireAdminPage } from '@/lib/admin/guard';

export const dynamic = 'force-dynamic';

export default async function AdminDeletionRequestsPage() {
  await requireAdminPage();

  // Approving a request deletes the event and the request row with it, so the
  // only rows that survive here are the open ones and the ones turned down.
  const requests = await prisma.eventDeletionRequest.findMany({
    include: {
      event: { select: { id: true, title: true, status: true, startsAt: true } },
      requestedBy: { select: { name: true, email: true } },
      reviewedBy: { select: { email: true } },
    },
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    take: 100,
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-ink">Deletion requests</h1>
      <p className="text-sm text-muted">
        Organizers delete an event outright while nothing is attached to it. Once it has tickets,
        orders or ledger entries the event is an accounting record, so removing it lands here.
        Approving erases that history for good.
      </p>

      {requests.length === 0 ? (
        <Card className="p-8 text-center text-muted">No deletion requests.</Card>
      ) : (
        <div className="space-y-3">
          {requests.map((request) => (
            <Card key={request.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    href={`/admin/events/${request.event.id}`}
                    className="font-semibold text-ink no-underline hover:underline"
                  >
                    {request.event.title}
                  </Link>
                  <p className="text-xs text-muted">
                    {request.requestedBy.name} ({request.requestedBy.email}) · requested{' '}
                    {formatDateTime(request.createdAt)} · event {request.event.status} ·{' '}
                    {formatDateTime(request.event.startsAt)}
                  </p>
                  {request.reason && (
                    <p className="mt-1 text-sm text-body">Organizer: {request.reason}</p>
                  )}
                  {request.adminNotes && (
                    <p className="text-xs text-muted">
                      Admin{request.reviewedBy ? ` (${request.reviewedBy.email})` : ''}:{' '}
                      {request.adminNotes}
                    </p>
                  )}
                  {request.resolvedAt && (
                    <p className="text-xs text-muted">Answered {formatDateTime(request.resolvedAt)}</p>
                  )}
                </div>
                <StatusBadge status={request.status} />
              </div>

              {request.status === 'PENDING' && (
                <DeletionRequestActions requestId={request.id} eventTitle={request.event.title} />
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
