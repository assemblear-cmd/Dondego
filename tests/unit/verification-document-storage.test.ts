// Verification documents are personal papers. They go to a private bucket,
// the request row keeps the object's key rather than a URL, and the only way
// to read one is the gated download route, which hands an authorized reader a
// link that expires within a minute.
const { requireUser, isAdmin, findRequest } = vi.hoisted(() => ({
  requireUser: vi.fn(),
  isAdmin: vi.fn(),
  findRequest: vi.fn(),
}));

vi.mock('@/lib/authz', () => ({ requireUser, isAdmin }));
vi.mock('@/lib/prisma', () => ({
  prisma: { organizationVerificationRequest: { findUnique: findRequest } },
}));

import { GET } from '@/app/api/organizer/organization/verification/[id]/document/route';
import {
  DOCUMENT_LINK_SECONDS,
  MAX_VERIFICATION_DOC_BYTES,
  VERIFICATION_DOC_EXTENSIONS,
  resolveVerificationDocument,
  storeVerificationDocument,
} from '@/lib/organizations/documents';
import { MAX_SIGNED_URL_SECONDS } from '@/lib/storage/objectStore';
import { bucketSpecs } from '@/lib/storage/buckets';
import { EVENT_COVER_MIME_EXTENSIONS, MAX_EVENT_COVER_BYTES } from '@/lib/cover-image';

const STORE = 'https://store.supabase.test';
const KEY =
  'verification/0123456789abcdef0123456789abcdef-0d1c9f22-4a1b-4b0e-9f6e-2f0d7c1a55ab.pdf';
const fetchMock = vi.fn();

function signedResponse(key = KEY) {
  return new Response(
    JSON.stringify({ signedURL: `/object/sign/verification-documents/${key}?token=signed` }),
    { status: 200, headers: { 'content-type': 'application/json' } }
  );
}

beforeEach(() => {
  vi.stubEnv('SUPABASE_URL', STORE);
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'placeholder-for-tests');
  vi.stubEnv('SUPABASE_STORAGE_BUCKET', 'uploads');
  vi.stubEnv('SUPABASE_PRIVATE_BUCKET', '');
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('storing a verification document', () => {
  it('writes to the private bucket and keeps the key, not a URL', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    const file = new File([new Uint8Array([37, 80, 68, 70])], 'cédula.pdf', {
      type: 'application/pdf',
    });

    const stored = await storeVerificationDocument(file);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(
      new RegExp(`^${STORE}/storage/v1/object/verification-documents/verification/[a-f0-9]{32}-`)
    );
    expect(url).not.toContain('/uploads/');
    expect(init.headers['cache-control']).toBe('private, no-store');
    expect(stored.path).toMatch(/^private:verification\/[a-f0-9]{32}-[a-f0-9-]{36}\.pdf$/);
    expect(stored.path).not.toContain('http');
  });
});

describe('resolving a stored document', () => {
  it('asks the store for a signed link that expires within a minute', async () => {
    fetchMock.mockResolvedValue(signedResponse());

    const resolved = await resolveVerificationDocument(`private:${KEY}`, 'id-card.pdf');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${STORE}/storage/v1/object/sign/verification-documents/${KEY}`);
    expect(JSON.parse(init.body)).toEqual({ expiresIn: DOCUMENT_LINK_SECONDS });
    expect(DOCUMENT_LINK_SECONDS).toBeLessThanOrEqual(MAX_SIGNED_URL_SECONDS);
    expect(resolved).toEqual({
      kind: 'redirect',
      url: `${STORE}/storage/v1/object/sign/verification-documents/${KEY}?token=signed&download=id-card.pdf`,
    });
  });

  it('never redirects to a public URL an older row may carry', async () => {
    const legacy = `blob:${STORE}/storage/v1/object/public/uploads/${KEY}`;

    expect(await resolveVerificationDocument(legacy)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('gives nothing when the store does not have the object', async () => {
    fetchMock.mockResolvedValue(new Response('{"error":"not_found"}', { status: 400 }));

    expect(await resolveVerificationDocument(`private:${KEY}`)).toBeNull();
  });
});

describe('the download route', () => {
  const download = () =>
    GET(new Request('https://dondego.test/api/doc'), { params: Promise.resolve({ id: 'req_1' }) });

  beforeEach(() => {
    findRequest.mockReset().mockResolvedValue({
      documentPath: `private:${KEY}`,
      documentName: 'id-card.pdf',
      documentType: 'application/pdf',
      organization: { ownerId: 'usr_owner' },
    });
    isAdmin.mockReset().mockImplementation((user: { role: string }) => user.role === 'admin');
    fetchMock.mockResolvedValue(signedResponse());
  });

  it('sends an admin to a short-lived signed link nothing may cache', async () => {
    requireUser.mockResolvedValue({ id: 'usr_admin', role: 'admin' });

    const response = await download();

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toContain('/storage/v1/object/sign/');
    expect(response.headers.get('location')).toContain('download=id-card.pdf');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('lets the organizer who uploaded it read it too', async () => {
    requireUser.mockResolvedValue({ id: 'usr_owner', role: 'organizer' });

    expect((await download()).status).toBe(302);
  });

  it('refuses anyone else without signing anything', async () => {
    requireUser.mockResolvedValue({ id: 'usr_other', role: 'organizer' });

    const response = await download();

    expect(response.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('bucket configuration', () => {
  it('keeps verification documents in a private bucket with the upload limits', () => {
    const documents = bucketSpecs({}).find((bucket) => bucket.id === 'verification-documents');
    expect(documents).toEqual({
      id: 'verification-documents',
      public: false,
      fileSizeLimit: MAX_VERIFICATION_DOC_BYTES,
      allowedMimeTypes: Object.keys(VERIFICATION_DOC_EXTENSIONS).sort(),
    });
  });

  it('lets the public bucket hold poster images and nothing else', () => {
    const posters = bucketSpecs({}).find((bucket) => bucket.id === 'uploads');
    expect(posters).toMatchObject({ public: true, fileSizeLimit: MAX_EVENT_COVER_BYTES });
    expect(posters?.allowedMimeTypes).toEqual(Object.keys(EVENT_COVER_MIME_EXTENSIONS).sort());
    expect(posters?.allowedMimeTypes.every((type) => type.startsWith('image/'))).toBe(true);
  });
});
