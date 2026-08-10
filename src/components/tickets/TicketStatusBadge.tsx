import clsx from 'clsx';
import {
  ticketStatusLabel,
  ticketStatusTone,
  type TicketStatusLabelLocale,
} from '@/lib/tickets/my-tickets';

const toneClasses = {
  success: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  neutral: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  danger: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
} as const;

/**
 * Ticket state as the buyer reads it. The organizer's StatusBadge speaks the
 * enum (it is a console); this one speaks the buyer's language and only ever
 * carries ticket statuses.
 */
export function TicketStatusBadge({
  status,
  locale = 'en',
  className,
}: {
  status: string;
  locale?: TicketStatusLabelLocale;
  className?: string;
}) {
  return (
    <span
      className={clsx(
        'inline-block shrink-0 rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide',
        toneClasses[ticketStatusTone(status)],
        className
      )}
    >
      {ticketStatusLabel(status, locale)}
    </span>
  );
}
