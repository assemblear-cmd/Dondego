import { isReservedSlug, resolveOrganizationSlug } from '@/lib/organizations/slug';
import {
  canSubmitVerification,
  statusAfterDecision,
  verificationBadgeState,
} from '@/lib/organizations/verification';
import { isVerificationDocumentPath } from '@/lib/organizations/validation';

const free = async () => false;
const taken =
  (...slugs: string[]) =>
  async (candidate: string) =>
    slugs.includes(candidate);

describe('resolveOrganizationSlug', () => {
  it('folds accents the way the rest of the site does', async () => {
    expect(await resolveOrganizationSlug('Teatro Ñuñoa', free)).toBe('teatro-nunoa');
  });

  it('walks past a taken slug instead of failing', async () => {
    expect(await resolveOrganizationSlug('Teatro Municipal', taken('teatro-municipal'))).toBe(
      'teatro-municipal-2'
    );
  });

  it('keeps walking while each candidate is taken', async () => {
    const probe = taken('teatro-municipal', 'teatro-municipal-2', 'teatro-municipal-3');
    expect(await resolveOrganizationSlug('Teatro Municipal', probe)).toBe('teatro-municipal-4');
  });

  it('never hands out a reserved segment bare', async () => {
    expect(await resolveOrganizationSlug('admin', free)).toBe('admin-2');
  });

  it('falls back for a name with nothing ASCII in it', async () => {
    expect(await resolveOrganizationSlug('Театр 🎭', free)).toBe('organizacion');
  });

  it('knows which segments are reserved', () => {
    expect(isReservedSlug('organizations')).toBe(true);
    expect(isReservedSlug('teatro-mori')).toBe(false);
  });
});

describe('canSubmitVerification', () => {
  it('lets an unverified page apply', () => {
    expect(canSubmitVerification('UNVERIFIED')).toBe(true);
  });

  it('lets a rejected page apply again — usually the document was missing', () => {
    expect(canSubmitVerification('REJECTED')).toBe(true);
  });

  it('blocks a second application while one is under review', () => {
    expect(canSubmitVerification('PENDING')).toBe(false);
  });

  it('blocks an application from an already verified page', () => {
    expect(canSubmitVerification('VERIFIED')).toBe(false);
  });
});

describe('verificationBadgeState', () => {
  it('fills the check only when verified', () => {
    expect(verificationBadgeState('VERIFIED')).toBe('verified');
    expect(verificationBadgeState('PENDING')).toBe('pending');
    expect(verificationBadgeState('UNVERIFIED')).toBe('none');
    // A rejection returns to the plain hollow check rather than a state of its
    // own: the organizer can simply apply again.
    expect(verificationBadgeState('REJECTED')).toBe('none');
  });
});

describe('statusAfterDecision', () => {
  it('maps the admin action onto the organization status', () => {
    expect(statusAfterDecision('approve')).toBe('VERIFIED');
    expect(statusAfterDecision('reject')).toBe('REJECTED');
  });
});

describe('isVerificationDocumentPath', () => {
  // The object store this site is configured with, and a key shaped like the
  // ones storeVerificationDocument writes: a random token, then a UUID.
  const STORE = 'https://store.supabase.test';
  const KEY =
    'verification/0123456789abcdef0123456789abcdef-0d1c9f22-4a1b-4b0e-9f6e-2f0d7c1a55ab.pdf';
  const stored = (key: string, origin = STORE) =>
    `blob:${origin}/storage/v1/object/public/uploads/${key}`;

  beforeEach(() => {
    vi.stubEnv('SUPABASE_URL', STORE);
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'placeholder-for-tests');
    vi.stubEnv('SUPABASE_STORAGE_BUCKET', 'uploads');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('accepts the two handles the upload route issues', () => {
    expect(isVerificationDocumentPath('local:0d1c9f22-4a1b-4b0e-9f6e-2f0d7c1a55ab.pdf')).toBe(true);
    expect(isVerificationDocumentPath(stored(KEY))).toBe(true);
  });

  it('rejects a path that tries to walk out of the upload directory', () => {
    expect(isVerificationDocumentPath('local:../../.env')).toBe(false);
    expect(isVerificationDocumentPath('local:/etc/passwd')).toBe(false);
  });

  it('rejects a blob URL pointed at someone else’s host', () => {
    expect(isVerificationDocumentPath('blob:https://evil.example.com/doc.pdf')).toBe(false);
    // Without the `blob:` marker it is not a handle at all.
    expect(isVerificationDocumentPath(stored(KEY).slice('blob:'.length))).toBe(false);
  });

  // The download route sends an admin wherever the handle points, so "hosted
  // by the same provider" is not good enough: anyone can open a bucket there.
  it('rejects another store on the same provider', () => {
    expect(isVerificationDocumentPath(stored(KEY, 'https://other.supabase.test'))).toBe(false);
    expect(
      isVerificationDocumentPath(
        'blob:https://abc123.public.blob.vercel-storage.com/verification/x.pdf'
      )
    ).toBe(false);
  });

  it('rejects a key the upload route could not have written', () => {
    expect(isVerificationDocumentPath(stored('events/1763-poster.jpg'))).toBe(false);
    expect(isVerificationDocumentPath(stored('verification/../events/poster.pdf'))).toBe(false);
    expect(isVerificationDocumentPath(stored('verification/notes.pdf'))).toBe(false);
  });

  it('rejects every stored URL when no store is configured', () => {
    vi.stubEnv('SUPABASE_URL', '');
    expect(isVerificationDocumentPath(stored(KEY))).toBe(false);
  });

  it('rejects an extension the upload route never issues', () => {
    expect(isVerificationDocumentPath('local:script.svg')).toBe(false);
    expect(isVerificationDocumentPath('local:payload.html')).toBe(false);
  });
});
