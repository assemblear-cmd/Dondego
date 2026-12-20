import { getCurrentUser } from '@/lib/auth';
import { organizerBalances } from '@/lib/finance/ledger';
import { formatMoney } from '@/lib/money';
import { Card } from '@/components/ui';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

export default async function OrganizerPayoutsPage() {
  const user = (await getCurrentUser())!;
  const locale = await getLocale();
  const t = getOrganizerCopy(locale);

  const balances = await organizerBalances(user.id);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold text-ink">{t.payouts.title}</h1>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-lg font-bold text-ink">{formatMoney(balances.grossClp)}</p>
          <p className="text-xs text-muted">{t.payouts.grossRevenue}</p>
        </Card>
        <Card className="p-4">
          <p className="text-lg font-bold text-ink">{formatMoney(balances.commissionClp)}</p>
          <p className="text-xs text-muted">{t.payouts.commission}</p>
        </Card>
        <Card className="p-4">
          <p className="text-lg font-bold text-ink">{formatMoney(balances.netClp)}</p>
          <p className="text-xs text-muted">{t.payouts.netRevenue}</p>
        </Card>
        <Card className="p-4">
          <p className="text-lg font-bold text-ink">{formatMoney(balances.pendingClp)}</p>
          <p className="text-xs text-muted">{t.payouts.pendingBalance}</p>
        </Card>
        <Card className="p-4">
          <p className="text-lg font-bold text-ink">{formatMoney(balances.availableClp)}</p>
          <p className="text-xs text-muted">{t.payouts.availableBalance}</p>
        </Card>
        <Card className="p-4">
          <p className="text-lg font-bold text-ink">{formatMoney(balances.paidOutClp)}</p>
          <p className="text-xs text-muted">{t.payouts.paidOut}</p>
        </Card>
      </div>
    </div>
  );
}
