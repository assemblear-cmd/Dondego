import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { formatMoney } from '@/lib/money';
import { formatDateTime } from '@/lib/format';
import { Card, Disclosure, LinkButton } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';

export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage() {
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
    { href: '/admin/events?filter=review', label: 'Event submissions', count: pendingEvents },
    { href: '/admin/promotions', label: 'Promotion requests', count: pendingPromoItems },
    { href: '/admin/payouts', label: 'Payout requests', count: pendingPayouts },
  ];

  const money = [
    { label: 'Gross ticket sales', value: formatMoney(gross) },
    { label: 'Platform commission', value: formatMoney(commission) },
    { label: 'Organizer payable', value: formatMoney(payable) },
    { label: 'Held in payout requests', value: formatMoney(payoutHolds._sum.amountClp ?? 0) },
  ];

  const eventLists = [
    { title: 'Awaiting moderation', events: moderationEvents, href: '/admin/events?filter=review', empty: 'Nothing waiting on you.' },
    { title: 'Active', events: activeEvents, href: '/admin/events?filter=published', empty: 'No published events.' },
    { title: 'Rejected', events: rejectedEvents, href: '/admin/events?filter=rejected', empty: 'Nothing rejected.' },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">Admin dashboard</h1>
        {/* Two buttons side by side on a phone, each half the row, the way the
            app pairs its console actions — not one stretched full-width block
            above another. */}
        <div className="grid w-full grid-cols-2 items-center gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <LinkButton href="/organizer/events/new" variant="secondary" size="sm">
            Create event
          </LinkButton>
          <LinkButton href="/admin/events" variant="primary" size="sm">
            Admin events
          </LinkButton>
        </div>
      </div>

      {/* The queues are the reason an admin opens this page. On a phone each
          one is a tappable row — count, what it is, chevron — like the account
          list in the app; on a desktop they stay the three tiles. */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
        {queues.map((queue) => (
          <Link key={queue.href} href={queue.href} className="no-underline">
            <Card className="flex items-center gap-3 p-4 transition hover:border-coral sm:block sm:p-5">
              <p className="text-3xl font-extrabold text-ink">{queue.count}</p>
              <p className="min-w-0 flex-1 text-sm text-muted">{queue.label} awaiting review</p>
              <span aria-hidden className="shrink-0 text-lg text-muted sm:hidden">
                ›
              </span>
            </Card>
          </Link>
        ))}
      </div>

      {/* Money is reference data, not a queue — folded away so the lists an
          admin actually acts on sit higher up the page. */}
      <Disclosure title="Money" summary={`Gross ${formatMoney(gross)}`}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {money.map((stat) => (
            <Card key={stat.label} className="p-4">
              <p className="text-lg font-bold text-ink">{stat.value}</p>
              <p className="text-xs text-muted">{stat.label}</p>
            </Card>
          ))}
        </div>
      </Disclosure>

      {/* `min-w-0` on the columns: a grid item defaults to min-width:auto, so
          the nowrap title inside each row set the column's width and pushed the
          whole page sideways on a phone. */}
      <div className="grid gap-6 lg:grid-cols-3">
        {eventLists.map((list) => (
          <section key={list.title} className="min-w-0">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold text-ink">{list.title}</h2>
              <Link href={list.href} className="text-sm font-semibold text-coral no-underline hover:underline">
                See all →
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
                    className="flex items-start justify-between gap-3 p-4 text-sm no-underline sm:p-3"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">{event.title}</span>
                      <span className="mt-0.5 block truncate text-muted">
                        {formatDateTime(event.startsAt)} · {event.organizer.email}
                      </span>
                    </span>
                    <StatusBadge status={event.status} />
                  </Link>
                ))}
              </Card>
            )}
          </section>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="min-w-0">
          <h2 className="mb-3 text-lg font-bold text-ink">Recent ticket sales</h2>
          {recentOrders.length === 0 ? (
            <Card className="p-6 text-sm text-muted">No paid orders yet.</Card>
          ) : (
            <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
              {recentOrders.map((order) => (
                <div key={order.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{order.event.title}</p>
                    <p className="text-xs text-muted">{formatDateTime(order.createdAt)}</p>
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
          <h2 className="mb-3 text-lg font-bold text-ink">Recent scan activity</h2>
          {recentScans.length === 0 ? (
            <Card className="p-6 text-sm text-muted">No scans yet.</Card>
          ) : (
            <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
              {recentScans.map((scan) => (
                <div key={scan.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{scan.event.title}</p>
                    <p className="text-xs text-muted">
                      {scan.scannedBy.email} · {formatDateTime(scan.createdAt)}
                    </p>
                  </div>
                  <StatusBadge status={scan.result} />
                </div>
              ))}
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}
