import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { formatMoney } from '@/lib/money';
import { formatDateTime } from '@/lib/format';
import { Card, Disclosure, LinkButton } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { getDictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage() {
  const locale = getLocale();
  const t = getDictionary(locale).admin.dashboard;

  const [
    pendingEvents,
    pendingPromoItems,
    pendingPayouts,
    recentOrders,
    recentScans,
    ledgerTotals,
    payoutHolds,
    moderationEvents,
    activeEvents,
    rejectedEvents,
  ] = await Promise.all([
    prisma.event.count({ where: { status: { in: ['SUBMITTED', 'IN_REVIEW', 'APPROVED'] } } }),
    prisma.promotionOrderItem.count({ where: { status: 'PENDING_REVIEW' } }),
    prisma.payoutRequest.count({ where: { status: { in: ['PENDING', 'IN_REVIEW'] } } }),
    prisma.order.findMany({
      where: { status: { in: ['PAID', 'paid'] } },
      include: { event: { select: { title: true } } },
      orderBy: { createdAt: 'desc' },
      take: 8,
    }),
    prisma.ticketScan.findMany({
      include: {
        event: { select: { title: true } },
        scannedBy: { select: { email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 8,
    }),
    prisma.ledgerTransaction.groupBy({
      by: ['type'],
      where: { type: { in: ['TICKET_SALE_GROSS', 'PLATFORM_COMMISSION', 'ORGANIZER_NET_CREDIT', 'REFUND_DEBIT', 'PAYOUT_PAID'] } },
      _sum: { amountClp: true },
    }),
    prisma.payoutRequest.aggregate({
      where: { status: { in: ['PENDING', 'IN_REVIEW', 'APPROVED', 'PROCESSING'] } },
      _sum: { amountClp: true },
    }),
    // The three lists an admin opens this page for: what is waiting on them,
    // what is live, and what they turned down. Counters alone said how many
    // without saying which.
    prisma.event.findMany({
      where: { status: { in: ['SUBMITTED', 'IN_REVIEW', 'APPROVED'] } },
      include: { organizer: { select: { email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
    prisma.event.findMany({
      where: { status: 'PUBLISHED' },
      include: { organizer: { select: { email: true } } },
      orderBy: { startsAt: 'asc' },
      take: 10,
    }),
    prisma.event.findMany({
      where: { status: 'REJECTED' },
      include: { organizer: { select: { email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);

  const sumOf = (type: string) =>
    ledgerTotals.find((row) => row.type === type)?._sum.amountClp ?? 0;
  const gross = sumOf('TICKET_SALE_GROSS');
  const commission = Math.abs(sumOf('PLATFORM_COMMISSION'));
  const organizerNet = sumOf('ORGANIZER_NET_CREDIT') + sumOf('REFUND_DEBIT');
  const paidOut = Math.abs(sumOf('PAYOUT_PAID'));
  // Owed to organizers = lifetime net minus already paid out.
  const payable = organizerNet - paidOut;

  const queues = [
    { href: '/admin/events?filter=review', label: t.queueEvents, count: pendingEvents },
    { href: '/admin/promotions', label: t.queuePromotions, count: pendingPromoItems },
    { href: '/admin/payouts', label: t.queuePayouts, count: pendingPayouts },
  ];

  const money = [
    { label: t.gross, value: formatMoney(gross) },
    { label: t.commission, value: formatMoney(commission) },
    { label: t.payable, value: formatMoney(payable) },
    { label: t.held, value: formatMoney(payoutHolds._sum.amountClp ?? 0) },
  ];

  const eventLists = [
    { title: t.listReview, events: moderationEvents, href: '/admin/events?filter=review', empty: t.emptyReview },
    { title: t.listActive, events: activeEvents, href: '/admin/events?filter=published', empty: t.emptyActive },
    { title: t.listRejected, events: rejectedEvents, href: '/admin/events?filter=rejected', empty: t.emptyRejected },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">{t.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <LinkButton href="/organizer/events/new" variant="secondary" size="sm">
            {t.createEvent}
          </LinkButton>
          <LinkButton href="/admin/events" variant="primary" size="sm">
            {t.adminEvents}
          </LinkButton>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {queues.map((queue) => (
          <Link key={queue.href} href={queue.href} className="no-underline">
            <Card className="p-5 transition hover:border-coral">
              <p className="text-3xl font-extrabold text-ink">{queue.count}</p>
              <p className="text-sm text-muted">
                {fill(t.awaitingReview, { label: queue.label })}
              </p>
            </Card>
          </Link>
        ))}
      </div>

      {/* Money is reference data, not a queue — folded away so the lists an
          admin actually acts on sit higher up the page. */}
      <Disclosure title={t.money} summary={fill(t.moneySummary, { amount: formatMoney(gross) })}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {money.map((stat) => (
            <Card key={stat.label} className="p-4">
              <p className="text-lg font-bold text-ink">{stat.value}</p>
              <p className="text-xs text-muted">{stat.label}</p>
            </Card>
          ))}
        </div>
      </Disclosure>

      <div className="grid gap-6 lg:grid-cols-3">
        {eventLists.map((list) => (
          <section key={list.title} className="min-w-0">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold text-ink">{list.title}</h2>
              <Link href={list.href} className="text-sm font-semibold text-coral no-underline hover:underline">
                {t.seeAll}
              </Link>
            </div>
            {list.events.length === 0 ? (
              <Card className="p-6 text-sm text-muted">{list.empty}</Card>
            ) : (
              <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
                {list.events.map((event) => (
                  <Link
                    key={event.id}
                    href={`/admin/events/${event.id}`}
                    className="flex items-start justify-between gap-3 p-3 text-sm no-underline"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-ink">{event.title}</span>
                      <span className="mt-0.5 block truncate text-muted">
                        {formatDateTime(event.startsAt, locale)} · {event.organizer.email}
                      </span>
                    </span>
                    <StatusBadge status={event.status} locale={locale} />
                  </Link>
                ))}
              </Card>
            )}
          </section>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="min-w-0">
          <h2 className="mb-3 text-lg font-bold text-ink">{t.recentSales}</h2>
          {recentOrders.length === 0 ? (
            <Card className="p-6 text-sm text-muted">{t.noSales}</Card>
          ) : (
            <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
              {recentOrders.map((order) => (
                <div key={order.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{order.event.title}</p>
                    <p className="text-xs text-muted">{formatDateTime(order.createdAt, locale)}</p>
                  </div>
                  <span className="shrink-0 font-bold text-ink">
                    {formatMoney(order.totalCents, order.currency)}
                  </span>
                </div>
              ))}
            </Card>
          )}
        </section>

        <section className="min-w-0">
          <h2 className="mb-3 text-lg font-bold text-ink">{t.recentScans}</h2>
          {recentScans.length === 0 ? (
            <Card className="p-6 text-sm text-muted">{t.noScans}</Card>
          ) : (
            <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
              {recentScans.map((scan) => (
                <div key={scan.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{scan.event.title}</p>
                    <p className="text-xs text-muted">
                      {scan.scannedBy.email} · {formatDateTime(scan.createdAt, locale)}
                    </p>
                  </div>
                  <StatusBadge status={scan.result} locale={locale} kind="general" />
                </div>
              ))}
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}
