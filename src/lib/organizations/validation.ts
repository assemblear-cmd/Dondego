import { z } from '@/lib/zod';
import { coverImageSchema } from '@/lib/cover-image';

// Zod schemas for organization pages and their blue-check applications. Split
// from src/lib/organizer/validation.ts (events, tickets, payouts) so the two
// areas stay independently readable.

const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(''));

// Organizers paste a link to their own site. Only http(s) is accepted, so a
// page can never carry a `javascript:` or `data:` URL into an anchor href.
const websiteSchema = z
  .string()
  .trim()
  .max(300)
  .refine((value) => {
    if (value === '') return true;
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Enter a valid https:// link.')
  .optional()
  .or(z.literal(''));

export const organizationProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Give the organization a name.')
    .max(120, 'Keep the name under 120 characters.'),
  description: optionalText(2000),
  city: optionalText(120),
  website: websiteSchema,
  contactEmail: z.string().trim().email('Enter a valid contact email.').optional().or(z.literal('')),
  contactPhone: optionalText(40),
  // Logo and cover reuse the event-poster rule: an uploaded path or an http(s)
  // image URL, nothing else.
  logoUrl: coverImageSchema,
  coverImage: coverImageSchema,
});

export const organizationUpdateSchema = organizationProfileSchema.partial();

// Where an uploaded document lives. `private:` is followed by the object's key
// in the private bucket, `local:` by a filename inside
// private-uploads/verification. Neither is a URL: the document has no address
// of its own, and only the gated download route turns a handle into something
// a browser can open. The shapes are pinned here because the value makes a
// round trip through the browser between upload and submit: without this, a
// crafted value could point the download route at another object or path.
//
// The key has to be one storeVerificationDocument could have written, which
// also keeps it inside the verification/ folder.
const PRIVATE_DOCUMENT_RE =
  /^private:verification\/[a-f0-9]{32}-[a-f0-9-]{36}\.(?:pdf|jpg|png|webp)$/;
const LOCAL_DOCUMENT_RE = /^local:[A-Za-z0-9-]+\.(?:pdf|jpg|png|webp)$/;

export function isVerificationDocumentPath(value: string): boolean {
  return PRIVATE_DOCUMENT_RE.test(value) || LOCAL_DOCUMENT_RE.test(value);
}

const documentPathSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => value === '' || isVerificationDocumentPath(value),
    'Attach the document again — that upload is no longer valid.'
  )
  .optional()
  .or(z.literal(''));

// The blue-check application. Name, message and contact email are required:
// they are what an admin actually reviews. The document is optional because a
// well-known venue is often verifiable without one.
export const verificationRequestSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(3, 'Enter your full name.')
    .max(160, 'Keep your name under 160 characters.'),
  message: z
    .string()
    .trim()
    .min(20, 'Tell us how you are connected to this organization (at least 20 characters).')
    .max(2000, 'Keep the message under 2000 characters.'),
  contactEmail: z.string().trim().email('Enter a valid contact email.'),
  contactPhone: optionalText(40),
  documentPath: documentPathSchema,
  documentName: optionalText(200),
  documentType: optionalText(120),
});

export const verificationDecisionSchema = z.object({
  action: z.enum(['approve', 'reject']),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
});
