import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { organizerBalances } from '@/lib/finance/ledger';
import { formatDateTime } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import { Card, LinkButton } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { EventPosterThumb } from '@/components/organizer/EventPosterThumb';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

export default async function OrganizerDashboardPage() {
  const user = (await getCurrentUser())!;
  const locale = getLocale();
  const t = getOrganizerCopy(locale);

  const [events, soldTickets, checkedIn, balances, payouts, promoOrders] = await Promise.all([
    prisma.event.findMany({
      where: { organizerId: user.id },
      select: { id: true, title: true, status: true, startsAt: true, coverImage: true },
      orderBy: { createdAt: 'desc' },
      take: 6,
    }),
    prisma.ticket.count({
      where: { event: { organizerId: user.id }, status: { in: ['ISSUED', 'CHECKED_IN'] } },
    }),
    prisma.ticket.count({ where: { event: { organizerId: user.id }, status: 'CHECKED_IN' } }),
    organizerBalances(user.id),
    prisma.payoutRequest.findMany({
      where: { organizerId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: { event: { select: { title: true } } },
    }),
    prisma.promotionOrder.findMany({
      where: { organizerId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: { event: { select: { title: true } }, items: true },
    }),
  ]);

  const stats: Array<{ label: string; value: string }> = [
    { label: t.dashboard.ticketsSold, value: String(soldTickets) },
    { label: t.dashboard.checkedIn, value: String(checkedIn) },
    { label: t.dashboard.grossRevenue, value: formatMoney(balances.grossClp) },
    { label: t.dashboard.commission, value: formatMoney(balances.commissionClp) },
    { label: t.dashboard.netRevenue, value: formatMoney(balances.netClp) },
    { label: t.dashboard.pendingBalance, value: formatMoney(balances.pendingClp) },
    { label: t.dashboard.availableBalance, value: formatMoney(balances.availableClp) },
    { label: t.dashboard.paidOut, value: formatMoney(balances.paidOutClp) },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-ink">{t.dashboard.title}</h1>
        {/* The app's console gives "Create event" the whole row and pairs the
            scanner and payouts underneath it. Three links on one phone line
            read as a squeezed sentence, so the web does the same thing. */}
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <LinkButton
            href="/organizer/events/new"
            variant="primary"
            size="sm"
            className="w-full sm:w-auto"
          >
            {t.dashboard.createEvent}
          </LinkButton>
          {/* `sm:contents` drops the pairing wrapper again, so on a desktop the
              three buttons sit on one line as before. */}
          <div className="grid grid-cols-2 gap-2 sm:contents">
            <LinkButton href="/organizer/scanner" variant="secondary" size="sm">
              {t.dashboard.openScanner}
            </LinkButton>
            <LinkButton href="/organizer/payouts" variant="secondary" size="sm">
              {t.dashboard.payouts}
            </LinkButton>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label} className="p-4">
            <p className="text-lg font-bold text-ink">{stat.value}</p>
            <p className="text-xs text-muted">{stat.label}</p>
          </Card>
        ))}
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-ink">{t.dashboard.yourEvents}</h2>
          <Link href="/organizer/events" className="text-sm font-semibold text-coral no-underline hover:underline">
            {t.dashboard.allEvents}
          </Link>
        </div>
        {events.length === 0 ? (
          <Card className="p-8 text-center text-muted">{t.dashboard.noEvents}</Card>
        ) : (
          <div className="space-y-2">
            {events.map((event) => (
              <Card key={event.id} className="flex items-center gap-4 p-4">
                <Link
                  href={`/organizer/events/${event.id}`}
                  className="flex min-w-0 flex-1 items-center gap-3 no-underline"
                >
                  <EventPosterThumb eventId={event.id} title={event.title} coverImage={event.coverImage} className="w-16 sm:w-20" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink hover:text-coral">
                      {event.title}
                    </span>
                    <span className="mt-0.5 block text-sm text-muted">
                      {formatDateTime(event.startsAt, locale)}
                    </span>
                  </span>
                </Link>
                <StatusBadge status={event.status} locale={locale} />
              </Card>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-3 text-lg font-bold text-ink">{t.dashboard.payoutRequests}</h2>
          {payouts.length === 0 ? (
            <Card className="p-6 text-sm text-muted">{t.dashboard.noPayoutRequests}</Card>
          ) : (
            <div className="space-y-2">
              {payouts.map((payout) => (
                <Card key={payout.id} className="flex items-center justify-between gap-3 p-4 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{payout.event.title}</p>
                    <p className="text-muted">{formatMoney(payout.amountClp)}</p>
                  </div>
                  <StatusBadge status={payout.status} locale={locale} kind="generic" />
                </Card>
              ))}
            </div>
          )}
        </section>

        <section>
          <h2 className="mb-3 text-lg font-bold text-ink">{t.dashboard.promotionOrders}</h2>
          {promoOrders.length === 0 ? (
            <Card className="p-6 text-sm text-muted">{t.dashboard.noPromotionOrders}</Card>
          ) : (
            <div className="space-y-2">
              {promoOrders.map((order) => (
                <Card key={order.id} className="flex items-center justify-between gap-3 p-4 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{order.event.title}</p>
                    <p className="text-muted">
                      {t.dashboard.itemCount(order.items.length)} · {formatMoney(order.totalClp)}
                    </p>
                  </div>
                  <StatusBadge status={order.status} locale={locale} kind="generic" />
                </Card>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
