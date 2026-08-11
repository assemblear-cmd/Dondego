import { prisma } from '@/lib/prisma';
import { formatMoney } from '@/lib/money';
import { formatDateTime } from '@/lib/format';
import { Card } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { TicketAdminActions } from '@/components/admin/TicketAdminActions';
import { getDictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

export default async function AdminTicketsPage() {
  const locale = getLocale();
  const t = getDictionary(locale).admin.tickets;

  const [orders, tickets] = await Promise.all([
    prisma.order.findMany({
      include: {
        event: { select: { title: true } },
        payment: { select: { status: true, provider: true } },
        _count: { select: { tickets: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
    prisma.ticket.findMany({
      include: {
        event: { select: { title: true } },
        ticketType: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
  ]);

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold text-ink">{t.title}</h1>

      <section>
        <h2 className="mb-3 text-lg font-bold text-ink">{t.recentOrders}</h2>
        {orders.length === 0 ? (
          <Card className="p-6 text-sm text-muted">{t.noOrders}</Card>
        ) : (
          <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
            {orders.map((order) => (
              <div key={order.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">
                    {order.event.title} · {order.buyerEmail}
                  </p>
                  <p className="text-xs text-muted">
                    {formatDateTime(order.createdAt, locale)} ·{' '}
                    {fill(t.ticketCount, { count: order._count.tickets })} ·{' '}
                    {fill(t.payment, { status: order.payment?.status ?? t.paymentLegacy })}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-bold text-ink">
                    {formatMoney(order.totalCents, order.currency)}
                  </span>
                  <StatusBadge status={order.status.toUpperCase()} locale={locale} kind="general" />
                </div>
              </div>
            ))}
          </Card>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-bold text-ink">{t.recentTickets}</h2>
        {tickets.length === 0 ? (
          <Card className="p-6 text-sm text-muted">{t.noTickets}</Card>
        ) : (
          <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
            {tickets.map((ticket) => (
              <div key={ticket.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">
                    {ticket.event.title} · {ticket.ticketType.name}
                  </p>
                  <p className="text-xs text-muted">
                    {ticket.attendeeEmail ?? '—'} · {formatDateTime(ticket.createdAt, locale)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StatusBadge status={ticket.status} locale={locale} kind="general" />
                  {['ISSUED', 'CHECKED_IN'].includes(ticket.status) && (
                    <TicketAdminActions ticketId={ticket.id} copy={t} />
                  )}
                </div>
              </div>
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}
