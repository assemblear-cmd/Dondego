import { slugify } from '@/lib/data/sourceInput';

// Organization page slugs. Derived from the name once, at creation, and never
// changed afterwards so /organizations/<slug> links keep working. The ASCII
// folding itself is the same rule admin sources already use ("Teatro Ñuñoa" →
// "teatro-nunoa"), so both kinds of page produce the same shape of URL.

// Segments that would shadow a real route or read as a system page. Claiming
// one is never allowed, so nobody can register an organization at
// /organizations/admin and have it look official.
const RESERVED_SLUGS = new Set([
  'new',
  'edit',
  'admin',
  'api',
  'login',
  'logout',
  'register',
  'organizer',
  'organizations',
  'events',
  'settings',
  'verify',
  'verification',
]);

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug);
}

/**
 * Picks the first free slug for `name`, given a probe that reports whether a
 * candidate is already taken. A name that folds to nothing (all emoji, all
 * Cyrillic) falls back to `organizacion`, so creating a page never fails over a
 * name the database itself would happily store.
 *
 * The probe is injected instead of reaching for Prisma so the collision walk is
 * unit-testable without a database.
 */
export async function resolveOrganizationSlug(
  name: string,
  isTaken: (candidate: string) => Promise<boolean>
): Promise<string> {
  const base = slugify(name) || 'organizacion';

  // A reserved base never goes out bare — it starts at `-2`, the same shape a
  // collision produces, so the URL still reads naturally.
  let candidate = isReservedSlug(base) ? `${base}-2` : base;

  for (let suffix = 2; await isTaken(candidate); suffix += 1) {
    candidate = `${base}-${suffix}`;
    // Pathological case (a hundred venues sharing one name): give up on the
    // readable form rather than walking forever.
    if (suffix > 50) return `${base}-${Date.now().toString(36)}`;
  }

  return candidate;
}
