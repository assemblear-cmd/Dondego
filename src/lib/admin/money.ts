import { prisma } from '@/lib/prisma';
import { formatMoney } from '@/lib/money';

/**
 * The platform's four money lines, formatted for display.
 *
 * These used to be a panel on the dashboard. They are reference numbers rather
 * than work an admin does, so they now live at the foot of the Menu — which is
 * rendered by the admin layout, hence a shared helper instead of page-local
 * arithmetic.
 */
export async function adminMoneySummary(): Promise<{ label: string; value: string }[]> {
  const [ledgerTotals, payoutHolds] = await Promise.all([
    prisma.ledgerTransaction.groupBy({
      by: ['type'],
      where: {
        type: {
          in: [
            'TICKET_SALE_GROSS',
            'PLATFORM_COMMISSION',
            'ORGANIZER_NET_CREDIT',
            'REFUND_DEBIT',
            'PAYOUT_PAID',
          ],
        },
      },
      _sum: { amountClp: true },
    }),
    prisma.payoutRequest.aggregate({
      where: { status: { in: ['PENDING', 'IN_REVIEW', 'APPROVED', 'PROCESSING'] } },
      _sum: { amountClp: true },
    }),
  ]);

  const sumOf = (type: string) => ledgerTotals.find((row) => row.type === type)?._sum.amountClp ?? 0;

  const organizerNet = sumOf('ORGANIZER_NET_CREDIT') + sumOf('REFUND_DEBIT');
  const paidOut = Math.abs(sumOf('PAYOUT_PAID'));

  return [
    { label: 'Gross ticket sales', value: formatMoney(sumOf('TICKET_SALE_GROSS')) },
    { label: 'Platform commission', value: formatMoney(Math.abs(sumOf('PLATFORM_COMMISSION'))) },
    // Owed to organizers = lifetime net minus what has already been paid out.
    { label: 'Organizer payable', value: formatMoney(organizerNet - paidOut) },
    { label: 'Held in payout requests', value: formatMoney(payoutHolds._sum.amountClp ?? 0) },
  ];
}
