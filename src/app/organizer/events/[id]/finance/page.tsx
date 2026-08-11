import { notFound, redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';
import { eventFinance } from '@/lib/finance/ledger';
import { formatMoney } from '@/lib/money';
import { formatDateTime } from '@/lib/format';
import { Card } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { PayoutRequestButton } from '@/components/organizer/PayoutRequestButton';
import { getDictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

export default async function OrganizerFinancePage({ params }: { params: { id: string } }) {
  const user = (await getCurrentUser())!;
  const locale = getLocale();
  const dict = getDictionary(locale).organizer;
  const t = dict.finance;

  const event = await prisma.event.findUnique({ where: { id: params.id } });
  if (!event || (!isAdmin(user) && event.organizerId !== user.id)) notFound();

  // A free event has nothing to show here — no gross, no commission, no payout.
  // The tab is hidden in the console; this closes the direct URL too.
  if (event.isFree) redirect(`/organizer/events/${event.id}`);

  const [finance, ledger, payouts] = await Promise.all([
    eventFinance(event.id),
    prisma.ledgerTransaction.findMany({
      where: { eventId: event.id, organizerId: event.organizerId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    prisma.payoutRequest.findMany({
      where: { eventId: event.id },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const stats = [
    { label: t.ticketsSold, value: String(finance.soldTickets) },
    { label: t.checkedIn, value: String(finance.checkedInTickets) },
    { label: t.grossRevenue, value: formatMoney(finance.grossClp) },
    { label: t.commission, value: formatMoney(finance.commissionClp) },
    { label: t.netRevenue, value: formatMoney(finance.netClp) },
    { label: t.paidOut, value: formatMoney(finance.paidOutClp) },
    {
      label: finance.isCompleted ? t.availableForPayout : t.pendingUntilCompleted,
      value: formatMoney(finance.isCompleted ? finance.availableClp : finance.netClp),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">{fill(t.title, { title: event.title })}</h1>
        <StatusBadge status={event.status} locale={locale} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label} className="p-4">
            <p className="text-lg font-bold text-ink">{stat.value}</p>
            <p className="text-xs text-muted">{stat.label}</p>
          </Card>
        ))}
      </div>

      <Card className="p-5">
        <h2 className="mb-2 text-lg font-bold text-ink">{t.payoutTitle}</h2>
        {finance.isCompleted ? (
          finance.availableClp > 0 ? (
            <PayoutRequestButton
              eventId={event.id}
              availableClp={finance.availableClp}
              copy={dict.payouts}
            />
          ) : (
            <p className="text-sm text-muted">{t.noBalance}</p>
          )
        ) : (
          <p className="text-sm text-muted">{t.payoutLocked}</p>
        )}
        {payouts.length > 0 && (
          <div className="mt-4 space-y-2">
            {payouts.map((payout) => (
              <div key={payout.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-body">
                  {formatMoney(payout.amountClp)} · {formatDateTime(payout.createdAt, locale)}
                </span>
                <StatusBadge status={payout.status} locale={locale} kind="general" />
              </div>
            ))}
          </div>
        )}
      </Card>

      <section>
        <h2 className="mb-3 text-lg font-bold text-ink">{t.ledgerTitle}</h2>
        {ledger.length === 0 ? (
          <Card className="p-6 text-sm text-muted">{t.ledgerEmpty}</Card>
        ) : (
          <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
            {ledger.map((entry) => (
              <div key={entry.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    {t.ledgerTypes[entry.type as keyof typeof t.ledgerTypes] ??
                      entry.type.replace(/_/g, ' ')}
                  </p>
                  <p className="text-xs text-muted">{formatDateTime(entry.createdAt, locale)}</p>
                </div>
                <span
                  className={
                    entry.amountClp >= 0
                      ? 'font-bold text-green-700 dark:text-green-400'
                      : 'font-bold text-red-700 dark:text-red-400'
                  }
                >
                  {entry.amountClp >= 0 ? '+' : ''}
                  {formatMoney(entry.amountClp)}
                </span>
              </div>
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}
