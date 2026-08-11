import { prisma } from '@/lib/prisma';
import { formatMoney } from '@/lib/money';
import { formatDateTime } from '@/lib/format';
import { Card } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { PayoutActions } from '@/components/admin/PayoutActions';
import { getDictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { getLocale } from '@/i18n/getLocale';
import { eventStatusLabel } from '@/lib/event-status';

export const dynamic = 'force-dynamic';

export default async function AdminPayoutsPage() {
  const locale = getLocale();
  const t = getDictionary(locale).admin.payouts;

  const payouts = await prisma.payoutRequest.findMany({
    include: {
      event: { select: { title: true, status: true } },
      organizer: { select: { name: true, email: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-ink">{t.title}</h1>
      <p className="text-sm text-muted">{t.intro}</p>

      {payouts.length === 0 ? (
        <Card className="p-8 text-center text-muted">{t.empty}</Card>
      ) : (
        <div className="space-y-3">
          {payouts.map((payout) => (
            <Card key={payout.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    {formatMoney(payout.amountClp)} — {payout.event.title}
                  </p>
                  <p className="text-xs text-muted">
                    {payout.organizer.name} ({payout.organizer.email}) ·{' '}
                    {fill(t.requestedOn, { date: formatDateTime(payout.createdAt, locale) })} ·{' '}
                    {fill(t.eventStatus, {
                      status: eventStatusLabel(payout.event.status, locale) ?? payout.event.status,
                    })}
                  </p>
                  {payout.notes && (
                    <p className="text-xs text-muted">
                      {fill(t.organizerNote, { note: payout.notes })}
                    </p>
                  )}
                  {payout.adminNotes && (
                    <p className="text-xs text-muted">
                      {fill(t.adminNote, { note: payout.adminNotes })}
                    </p>
                  )}
                </div>
                <StatusBadge status={payout.status} locale={locale} kind="general" />
              </div>
              {['PENDING', 'IN_REVIEW', 'APPROVED', 'PROCESSING'].includes(payout.status) && (
                <PayoutActions payoutId={payout.id} status={payout.status} copy={t} />
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
