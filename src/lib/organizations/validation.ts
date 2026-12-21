import { z } from '@/lib/zod';
import { coverImageSchema } from '@/lib/cover-image';
import { publicObjectPrefix } from '@/lib/storage/objectStore';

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

// Where an uploaded document lives. `blob:` is a URL in this site's own object
// store, `local:` a filename inside private-uploads/verification. The shapes
// are pinned here because the value makes a round trip through the browser
// between upload and submit: without this, a crafted value could point the
// download route at an arbitrary path or host.
//
// The store's address is read from the configuration rather than matched as
// "some storage host". A pattern for the provider is satisfied by anybody's
// bucket there, and the download route sends an admin wherever the handle
// says. The key has to be one storeVerificationDocument could have written.
const STORED_DOCUMENT_KEY_RE =
  /^verification\/[a-f0-9]{32}-[a-f0-9-]{36}\.(?:pdf|jpg|png|webp)$/;
const LOCAL_DOCUMENT_RE = /^local:[A-Za-z0-9-]+\.(?:pdf|jpg|png|webp)$/;

function isStoredDocumentUrl(url: string): boolean {
  const prefix = publicObjectPrefix();
  return (
    prefix !== null &&
    url.startsWith(prefix) &&
    STORED_DOCUMENT_KEY_RE.test(url.slice(prefix.length))
  );
}

export function isVerificationDocumentPath(value: string): boolean {
  if (LOCAL_DOCUMENT_RE.test(value)) return true;
  return value.startsWith('blob:') && isStoredDocumentUrl(value.slice('blob:'.length));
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
