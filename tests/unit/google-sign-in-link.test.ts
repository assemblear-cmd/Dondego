// "Sign in with Google" reaching an account that already exists under the same
// address. Registration asks for no proof of an address, so a password account
// nobody ever confirmed may have been created by someone else — and its
// password must not outlive the moment the real owner arrives through Google.
const { jwtVerify, userFindUnique, userUpdate, userCreate, hashPassword, signToken } = vi.hoisted(
  () => ({
    jwtVerify: vi.fn(),
    userFindUnique: vi.fn(),
    userUpdate: vi.fn(),
    userCreate: vi.fn(),
    hashPassword: vi.fn(),
    signToken: vi.fn(),
  })
);

vi.mock('jose', () => ({ createRemoteJWKSet: () => 'google-jwks', jwtVerify }));
vi.mock('@/lib/prisma', () => ({
  prisma: { user: { findUnique: userFindUnique, update: userUpdate, create: userCreate } },
}));
vi.mock('@/lib/auth', () => ({ hashPassword, signToken }));

import { POST } from '@/app/api/v1/auth/google/route';

const signIn = () =>
  POST({
    headers: new Headers(),
    json: async () => ({ idToken: 'google-id-token' }),
  } as unknown as Request);

const ACCOUNT = {
  id: 'usr_1',
  email: 'ana@example.com',
  name: 'Ana',
  role: 'visitor',
  passwordHash: 'hash-set-at-registration',
  sessionVersion: 3,
};

describe('Google sign-in into an existing account', () => {
  beforeEach(() => {
    vi.stubEnv('GOOGLE_CLIENT_ID', 'client-id.apps.googleusercontent.test');
    vi.stubEnv('RATE_LIMIT_DISABLED', '1');
    jwtVerify.mockReset().mockResolvedValue({
      payload: { email: 'Ana@Example.com', email_verified: true, name: 'Ana' },
    });
    userFindUnique.mockReset();
    userCreate.mockReset();
    userUpdate.mockReset().mockImplementation(async ({ data }) => ({
      ...ACCOUNT,
      ...data,
      // What `{ increment: 1 }` leaves in the row.
      sessionVersion: data.sessionVersion ? ACCOUNT.sessionVersion + 1 : ACCOUNT.sessionVersion,
    }));
    hashPassword.mockReset().mockResolvedValue('hash-nobody-knows');
    signToken.mockReset().mockResolvedValue('session-token');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('replaces the password of an account nobody had confirmed', async () => {
    userFindUnique.mockResolvedValue({ ...ACCOUNT, emailVerifiedAt: null });

    const response = await signIn();

    expect(response.status).toBe(200);
    expect(userUpdate).toHaveBeenCalledOnce();
    const { where, data } = userUpdate.mock.calls[0][0];
    expect(where).toEqual({ id: 'usr_1' });
    expect(data.emailVerifiedAt).toBeInstanceOf(Date);
    expect(data.passwordHash).toBe('hash-nobody-knows');
    // What was hashed is random, not anything the request carried.
    expect(hashPassword.mock.calls[0][0]).toMatch(/^[a-f0-9]{64}$/);
  });

  // Whoever chose the replaced password may already be signed in with it. Their
  // sessions end with it, and the Google session is issued under the new version.
  it('ends every session issued under the replaced password', async () => {
    userFindUnique.mockResolvedValue({ ...ACCOUNT, emailVerifiedAt: null });

    await signIn();

    expect(userUpdate.mock.calls[0][0].data.sessionVersion).toEqual({ increment: 1 });
    expect(signToken).toHaveBeenCalledWith(expect.objectContaining({ id: 'usr_1' }), 4);
  });

  it('leaves the password of a confirmed account alone', async () => {
    userFindUnique.mockResolvedValue({ ...ACCOUNT, emailVerifiedAt: new Date('2026-08-17') });

    const response = await signIn();

    expect(response.status).toBe(200);
    expect(userUpdate).not.toHaveBeenCalled();
    expect(hashPassword).not.toHaveBeenCalled();
    expect(signToken).toHaveBeenCalledWith(expect.objectContaining({ id: 'usr_1' }), 3);
    await expect(response.json()).resolves.toMatchObject({
      token: 'session-token',
      user: { id: 'usr_1', email: 'ana@example.com' },
    });
  });

  it('refuses a Google account whose address Google has not verified', async () => {
    jwtVerify.mockResolvedValue({ payload: { email: 'ana@example.com', email_verified: false } });

    const response = await signIn();

    expect(response.status).toBe(401);
    expect(userFindUnique).not.toHaveBeenCalled();
  });
});
