import { prisma } from '@/lib/prisma';
import { formatMoney } from '@/lib/money';
import { formatDateTime } from '@/lib/format';
import { Card } from '@/components/ui';
import { MOSAIC_SLOTS } from '@/components/home/Mosaic';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { HomepageTileBoard } from '@/components/admin/HomepageTileBoard';
import { PromoItemActions } from '@/components/admin/PromoItemActions';
import { getTileBoard } from '@/lib/promotion/board';
import { getDictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

export default async function AdminPromotionsPage() {
  const locale = getLocale();
  const dict = getDictionary(locale).admin;
  const t = dict.promotions;

  const slots = await getTileBoard(MOSAIC_SLOTS);
  const orders = await prisma.promotionOrder.findMany({
    include: {
      event: { select: { id: true, title: true } },
      organizer: { select: { name: true, email: true } },
      payment: { select: { status: true } },
      items: {
        include: {
          promoService: { select: { name: true, code: true } },
          placement: { include: { tile: { select: { name: true } } } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-ink">{t.title}</h1>
      <p className="text-sm text-muted">{t.intro}</p>

      <HomepageTileBoard slots={slots} locale={locale} copy={dict.board} />

      <h2 className="text-lg font-bold text-ink">{t.ordersTitle}</h2>

      {orders.length === 0 ? (
        <Card className="p-8 text-center text-muted">{t.empty}</Card>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <Card key={order.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{order.event.title}</p>
                  <p className="text-xs text-muted">
                    {order.organizer.name} ({order.organizer.email}) ·{' '}
                    {formatDateTime(order.createdAt, locale)} ·{' '}
                    {fill(t.payment, { status: order.payment?.status ?? t.paymentNone })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-ink">{formatMoney(order.totalClp)}</span>
                  <StatusBadge status={order.status} locale={locale} kind="general" />
                </div>
              </div>

              <div className="space-y-3">
                {order.items.map((item) => (
                  <div
                    key={item.id}
                    className="rounded border border-black/10 p-3 dark:border-white/10"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold text-ink">
                          {item.kind === 'TILE_PLACEMENT'
                            ? `${item.placement?.tile.name ?? t.tilePlacement} · ${item.placement?.hours}h`
                            : item.promoService?.name ?? t.promoService}
                          {' · '}
                          {formatMoney(item.unitPriceClp)}
                        </p>
                        {item.placement && (
                          <p className="text-xs text-muted">
                            {formatDateTime(item.placement.startAt, locale)} →{' '}
                            {formatDateTime(item.placement.endAt, locale)}
                          </p>
                        )}
                        {item.adminNotes && (
                          <p className="text-xs text-muted">
                            {fill(t.note, { note: item.adminNotes })}
                          </p>
                        )}
                      </div>
                      <StatusBadge status={item.status} locale={locale} kind="general" />
                    </div>
                    {['PENDING_REVIEW', 'PAID', 'APPROVED'].includes(item.status) && (
                      <div className="mt-2">
                        <PromoItemActions itemId={item.id} status={item.status} copy={t} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
