import { z } from '@/lib/zod';
import { coverImageSchema } from '@/lib/cover-image';

export const ROLES = ['visitor', 'organizer'] as const;

// Identity is established case-sensitively by `User.email @unique` (plain
// Postgres `text`), but authorization is evaluated case-INSENSITIVELY: ticket
// ownership (src/lib/tickets/my-tickets.ts) and scanner grants
// (src/lib/authz.ts) both lower-case before matching. Left unnormalized, those
// two halves disagree — registering `Victim@example.com` creates a second,
// distinct account that then inherits the real victim's tickets, their live QR
// entry codes, and any scanner grant issued to that address. Canonicalising
// here, at the one boundary every auth route parses through, keeps the halves
// in agreement. /api/v1/auth/google already lower-cases for the same reason.
const emailField = z.string().trim().email().toLowerCase();

export const registerSchema = z.object({
  name: z.string().min(2),
  email: emailField,
  password: z.string().min(8, 'Password must be at least 8 characters'),
  role: z.enum(ROLES).default('visitor'),
});

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1),
});

// Asking for a reset link names nothing but the address.
export const passwordResetRequestSchema = z.object({
  email: emailField,
});

// The new password follows the same rule registration does. The token is not
// part of the body: it travels in a cookie scoped to the reset routes.
export const passwordResetSchema = z.object({
  password: registerSchema.shape.password,
});

const ticketTypeInputSchema = z.object({
  name: z.string().min(1),
  price: z.coerce.number().min(0),
  quantity: z.coerce.number().int().min(1),
});

export const createEventSchema = z.object({
  title: z.string().min(3),
  description: z.string().min(10),
  category: z.string().min(1),
  venue: z.string().min(1),
  city: z.string().min(1),
  address: z.string().min(1),
  startsAt: z.string().min(1),
  endsAt: z.string().min(1),
  coverImage: coverImageSchema,
  ticketTypes: z.array(ticketTypeInputSchema).min(1),
});
