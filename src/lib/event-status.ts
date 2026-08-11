import type { EventStatus } from '@prisma/client';

export const EDITABLE_EVENT_STATUSES: EventStatus[] = ['DRAFT', 'REJECTED'];
export const REVIEW_EVENT_STATUSES: EventStatus[] = ['SUBMITTED', 'IN_REVIEW', 'APPROVED'];
export const ARCHIVED_EVENT_STATUSES: EventStatus[] = ['ARCHIVED', 'CANCELLED', 'COMPLETED'];

const EVENT_STATUS_LABELS = {
  en: {
    DRAFT: 'Created',
    SUBMITTED: 'In review',
    IN_REVIEW: 'In review',
    APPROVED: 'In review',
    PUBLISHED: 'Published',
    REJECTED: 'Publication rejected',
    ARCHIVED: 'Archived',
    CANCELLED: 'Archived',
    COMPLETED: 'Archived',
  },
  es: {
    DRAFT: 'Creado',
    SUBMITTED: 'En moderación',
    IN_REVIEW: 'En moderación',
    APPROVED: 'En moderación',
    PUBLISHED: 'Publicado',
    REJECTED: 'Publicación rechazada',
    ARCHIVED: 'Archivado',
    CANCELLED: 'Archivado',
    COMPLETED: 'Archivado',
  },
} as const;

export type EventStatusLabelLocale = keyof typeof EVENT_STATUS_LABELS;

// Everything the status chip renders that is not an Event.status: payout
// requests, promotion orders, placements, tickets, scans, scanner invitations
// and payments. Their enums overlap the event one on words like APPROVED and
// REJECTED but not on meaning — an approved payout is not "in review" — so
// they read from their own table rather than borrowing the event wording.
const GENERAL_STATUS_LABELS: Record<EventStatusLabelLocale, Record<string, string>> = {
  en: {
    DRAFT: 'Draft',
    ACTIVE: 'Active',
    PAUSED: 'Paused',
    SOLD_OUT: 'Sold out',
    ARCHIVED: 'Archived',
    ISSUED: 'Issued',
    CHECKED_IN: 'Checked in',
    CANCELLED: 'Cancelled',
    REFUNDED: 'Refunded',
    PARTIALLY_REFUNDED: 'Partly refunded',
    EXPIRED: 'Expired',
    INVALIDATED: 'Invalidated',
    VALID: 'Valid',
    ALREADY_USED: 'Already used',
    INVALID: 'Invalid',
    EVENT_MISMATCH: 'Wrong event',
    NO_ACCESS: 'No access',
    INVITED: 'Invited',
    REVOKED: 'Revoked',
    AVAILABLE: 'Available',
    HELD: 'On hold',
    PENDING: 'Pending',
    PENDING_PAYMENT: 'Awaiting payment',
    PENDING_REVIEW: 'Pending review',
    IN_REVIEW: 'In review',
    REQUIRES_ACTION: 'Action needed',
    PAID: 'Paid',
    APPROVED: 'Approved',
    REJECTED: 'Rejected',
    LIVE: 'Live',
    REQUESTED: 'Requested',
    FULFILLED: 'Fulfilled',
    PROCESSING: 'Processing',
    FAILED: 'Failed',
    COMPLETED: 'Completed',
    PUBLISHED: 'Published',
    SUBMITTED: 'Submitted',
  },
  es: {
    DRAFT: 'Borrador',
    ACTIVE: 'Activo',
    PAUSED: 'En pausa',
    SOLD_OUT: 'Agotado',
    ARCHIVED: 'Archivado',
    ISSUED: 'Emitida',
    CHECKED_IN: 'Ingresó',
    CANCELLED: 'Cancelado',
    REFUNDED: 'Reembolsado',
    PARTIALLY_REFUNDED: 'Reembolso parcial',
    EXPIRED: 'Vencida',
    INVALIDATED: 'Anulada',
    VALID: 'Válida',
    ALREADY_USED: 'Ya utilizada',
    INVALID: 'Inválida',
    EVENT_MISMATCH: 'Otro evento',
    NO_ACCESS: 'Sin acceso',
    INVITED: 'Invitado',
    REVOKED: 'Revocado',
    AVAILABLE: 'Disponible',
    HELD: 'Reservado',
    PENDING: 'Pendiente',
    PENDING_PAYMENT: 'Pago pendiente',
    PENDING_REVIEW: 'Por revisar',
    IN_REVIEW: 'En revisión',
    REQUIRES_ACTION: 'Requiere acción',
    PAID: 'Pagado',
    APPROVED: 'Aprobado',
    REJECTED: 'Rechazado',
    LIVE: 'En vivo',
    REQUESTED: 'Solicitado',
    FULFILLED: 'Completado',
    PROCESSING: 'Procesando',
    FAILED: 'Fallido',
    COMPLETED: 'Completado',
    PUBLISHED: 'Publicado',
    SUBMITTED: 'Enviado',
  },
};

/** Label for a status outside the Event.status vocabulary. */
export function generalStatusLabel(
  status: string,
  locale: EventStatusLabelLocale = 'en'
): string | null {
  const labels = GENERAL_STATUS_LABELS[locale] ?? GENERAL_STATUS_LABELS.en;
  return labels[status] ?? null;
}

export function eventStatusLabel(status: string, locale: EventStatusLabelLocale = 'en'): string | null {
  const labels = EVENT_STATUS_LABELS[locale] ?? EVENT_STATUS_LABELS.en;
  switch (status) {
    case 'DRAFT':
      return labels.DRAFT;
    case 'SUBMITTED':
      return labels.SUBMITTED;
    case 'IN_REVIEW':
      return labels.IN_REVIEW;
    case 'APPROVED':
      return labels.APPROVED;
    case 'PUBLISHED':
      return labels.PUBLISHED;
    case 'REJECTED':
      return labels.REJECTED;
    case 'ARCHIVED':
      return labels.ARCHIVED;
    case 'CANCELLED':
      return labels.CANCELLED;
    case 'COMPLETED':
      return labels.COMPLETED;
    default:
      return null;
  }
}

export function isEventEditable(status: string): boolean {
  return EDITABLE_EVENT_STATUSES.includes(status as EventStatus);
}

export function isEventPublished(event: { status: string; isPublished: boolean }): boolean {
  return event.status === 'PUBLISHED' && event.isPublished;
}
