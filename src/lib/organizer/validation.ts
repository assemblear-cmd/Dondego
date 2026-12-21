import { z } from 'zod';
import { boundedArray } from '@/lib/bounded-array';
import { coverImageSchema } from '@/lib/cover-image';

// Zod schemas for the organizer/commerce module. Kept separate from
// src/lib/validations.ts (legacy MVP flows) so the two feature areas evolve
// independently.

// The title is the only thing an organizer has to supply: an event can be
// published with a name alone and filled in later. Everything else is optional
// and falls back to a documented default (src/lib/organizer/defaults.ts).
export const organizerEventSchema = z.object({
  title: z.string().trim().min(1, 'Give the event a name.').max(140),
  shortDescription: z.string().max(280).optional().or(z.literal('')),
  description: z.string().max(20000).optional().or(z.literal('')),
  category: z.string().min(1).default('otros'),
  // Dropped from the organizer form; the address doubles as the venue name.
  // Still accepted so older clients and the admin tooling keep working.
  venue: z.string().max(200).optional().or(z.literal('')),
  address: z.string().max(200).optional().or(z.literal('')),
  city: z.string().max(120).optional().or(z.literal('')),
  startsAt: z.string().optional().or(z.literal('')),
  endsAt: z.string().optional().or(z.literal('')),
  eventType: z.enum(['paid', 'free']).default('free'),
  coverImage: coverImageSchema,
  rules: z.string().max(5000).optional().or(z.literal('')),
  contactName: z.string().max(120).optional().or(z.literal('')),
  contactEmail: z.string().email('Enter a valid contact email.').optional().or(z.literal('')),
  contactPhone: z.string().max(40).optional().or(z.literal('')),
});

// Optional single ticket type declared straight from the create form, so a
// paid event does not need a second trip through the ticket manager.
export const organizerEventTicketSchema = z.object({
  name: z.string().trim().min(1).max(80).optional().or(z.literal('')),
  price: z.coerce.number().int().min(0).optional(),
  quantity: z.coerce.number().int().min(1).optional(),
  currency: z.string().max(3).optional().or(z.literal('')),
});

export const organizerEventCreateSchema = organizerEventSchema.extend({
  ticket: organizerEventTicketSchema.optional(),
  // true → create and send straight to moderation in one request.
  publish: z.boolean().optional().default(false),
});

export const ticketTypeCreateSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(500).optional().or(z.literal('')),
  price: z.coerce.number().int().min(0),
  currency: z.string().default('CLP'),
  quantity: z.coerce.number().int().min(1),
  perOrderLimit: z.coerce.number().int().min(1).optional().nullable(),
  salesStartAt: z.string().optional().or(z.literal('')),
  salesEndAt: z.string().optional().or(z.literal('')),
  status: z.enum(['DRAFT', 'ACTIVE', 'PAUSED', 'SOLD_OUT', 'ARCHIVED']).default('ACTIVE'),
});

export const ticketTypeUpdateSchema = ticketTypeCreateSchema.partial();

export const ticketCheckoutSchema = z.object({
  eventId: z.string().min(1),
  buyerName: z.string().min(2),
  buyerEmail: z.string().email(),
  // One line per ticket type the buyer picked; 50 is far more types than an
  // event has.
  items: boundedArray(
    z.object({
      ticketTypeId: z.string().min(1),
      quantity: z.coerce.number().int().min(0).max(20),
      // Free events issue one ticket per attendee, so an order for more than
      // one seat names each of them (seat order). Ignored for paid orders,
      // where every seat stays under the buyer's name.
      attendeeNames: boundedArray(z.string().max(120), { max: 20 }).optional(),
    }),
    { min: 1, max: 50 }
  ),
});

// Event owners can issue complimentary guest-list tickets straight from the
// public event page. Names are one-per-ticket and inventory is still consumed
// server-side; prices never arrive from the client.
export const organizerTicketGenerateSchema = z.object({
  ticketTypeId: z.string().min(1),
  guestNames: boundedArray(z.string().trim().min(2, 'Enter each guest’s name.').max(120), {
    min: 1,
    minMessage: 'Add at least one guest.',
    max: 20,
    maxMessage: 'Generate at most 20 tickets at a time.',
  }),
});

export const organizerTicketEmailSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
});

export const promotionQuoteSchema = z.object({
  tileId: z.string().min(1),
  startAt: z.string().min(1),
  hours: z.coerce.number().int().min(1),
});

export const promotionCheckoutSchema = z.object({
  eventId: z.string().min(1),
  tile: z
    .object({
      tileId: z.string().min(1),
      startAt: z.string().min(1),
      hours: z.coerce.number().int().min(1),
    })
    .optional(),
  serviceCodes: boundedArray(z.string().min(1), { max: 20 }).default([]),
});

export const scanRequestSchema = z.object({
  eventId: z.string().min(1),
  value: z.string().min(1).max(2048),
});

export const scannerGrantSchema = z.object({
  email: z.string().email(),
});

export const payoutRequestSchema = z.object({
  eventId: z.string().min(1),
  amountClp: z.coerce.number().int().positive().optional(),
  notes: z.string().max(500).optional().or(z.literal('')),
});

export const MODERATION_ACTIONS = [
  'approve',
  'reject',
  'archive',
  // Unlocks payouts: organizers can only request them for COMPLETED events.
  'complete',
] as const;

export const moderationActionSchema = z.object({
  action: z.enum(MODERATION_ACTIONS),
  notes: z.string().max(1000).optional().or(z.literal('')),
});

export const promoItemActionSchema = z.object({
  action: z.enum(['approve', 'reject', 'fulfill']),
  notes: z.string().max(1000).optional().or(z.literal('')),
});

// Admin-scheduled homepage tile placement: the event is named by whatever
// link was pasted, the window by two instants the browser already resolved to
// UTC.
export const adminTilePlacementSchema = z.object({
  position: z.coerce.number().int().min(1).max(99),
  eventRef: z.string().trim().min(1, 'Paste a link to the event.').max(2000),
  startAt: z.string().min(1, 'Pick when the placement starts.'),
  endAt: z.string().min(1, 'Pick when the placement ends.'),
});

export const payoutActionSchema = z.object({
  action: z.enum(['start_review', 'approve', 'reject', 'mark_paid']),
  notes: z.string().max(1000).optional().or(z.literal('')),
});

// The organizer's side of "delete this event". The reason is optional: an event
// with no history is removed on the spot without one, and the admin queue shows
// the event itself next to whatever was typed.
export const eventDeletionRequestSchema = z.object({
  reason: z.string().max(1000).optional().or(z.literal('')),
});

export const deletionRequestActionSchema = z.object({
  action: z.enum(['approve', 'decline']),
  notes: z.string().max(1000).optional().or(z.literal('')),
});

export const adminPricingSchema = z.object({
  tiles: boundedArray(
    z.object({ id: z.string().min(1), hourlyPriceClp: z.coerce.number().int().positive() }),
    { max: 100 }
  ).default([]),
  services: boundedArray(
    z.object({ id: z.string().min(1), priceClp: z.coerce.number().int().positive() }),
    { max: 100 }
  ).default([]),
});

export const ticketAdminActionSchema = z.object({
  action: z.enum(['invalidate', 'cancel']),
});
