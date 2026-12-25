// @vitest-environment node
// A session token is a 7-day JWT, and a signature cannot be taken back. What
// makes revocation possible is the account's session version: every token
// carries it, and a token is only honoured while it still matches the row.
const { userFindUnique, userUpdate, headerStore, cookieStore } = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
  headerStore: new Map<string, string>(),
  cookieStore: new Map<string, string>(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: { user: { findUnique: userFindUnique, update: userUpdate } },
}));
vi.mock('next/headers', () => ({
  headers: async () => ({ get: (name: string) => headerStore.get(name.toLowerCase()) ?? null }),
  cookies: async () => ({
    get: (name: string) =>
      cookieStore.has(name) ? { name, value: cookieStore.get(name) as string } : undefined,
    set: (name: string, value: string) => {
      cookieStore.set(name, value);
    },
  }),
}));

import { SignJWT } from 'jose';
import { getCurrentUser, revokeSessions, signToken } from '@/lib/auth';
import { POST as logoutEverywhere } from '@/app/api/auth/logout-all/route';
import { COOKIE_NAME } from '@/lib/session-cookie';

const SECRET = 'a-test-secret-of-sufficient-length';
const ANA = { id: 'usr_ana', email: 'ana@example.com', name: 'Ana', role: 'visitor' as const };

/** The row as the database holds it; tests move `sessionVersion` around. */
const row = { email: ANA.email, name: ANA.name, role: 'visitor', sessionVersion: 0 };

beforeEach(() => {
  vi.stubEnv('AUTH_SECRET', SECRET);
  headerStore.clear();
  cookieStore.clear();
  row.sessionVersion = 0;
  row.role = 'visitor';
  userFindUnique.mockReset().mockImplementation(async () => ({ ...row }));
  userUpdate.mockReset().mockImplementation(async ({ data }) => {
    if (data.sessionVersion?.increment) row.sessionVersion += data.sessionVersion.increment;
    return { sessionVersion: row.sessionVersion };
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('session version', () => {
  it('accepts a token issued under the current version', async () => {
    cookieStore.set(COOKIE_NAME, await signToken(ANA, 0));

    await expect(getCurrentUser()).resolves.toEqual(ANA);
  });

  it('refuses the old cookie once the account’s sessions are revoked', async () => {
    cookieStore.set(COOKIE_NAME, await signToken(ANA, 0));
    await revokeSessions({ user: { update: userUpdate } } as never, ANA.id);

    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it('refuses the old bearer token too — the app signs in with the same JWT', async () => {
    headerStore.set('authorization', `Bearer ${await signToken(ANA, 0)}`);
    row.sessionVersion = 1;

    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it('accepts the token issued after the revocation', async () => {
    row.sessionVersion = 2;
    cookieStore.set(COOKIE_NAME, await signToken(ANA, 2));

    await expect(getCurrentUser()).resolves.toEqual(ANA);
  });

  // Tokens minted before versions existed carry no claim. They read as version
  // 0, so the deploy signs nobody out, and the first revocation ends them.
  it('treats a token without a version as version 0', async () => {
    const legacy = await new SignJWT({ ...ANA })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('7d')
      .sign(new TextEncoder().encode(SECRET));
    cookieStore.set(COOKIE_NAME, legacy);

    await expect(getCurrentUser()).resolves.toEqual(ANA);
    row.sessionVersion = 1;
    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it('refuses a token for an account that no longer exists', async () => {
    cookieStore.set(COOKIE_NAME, await signToken(ANA, 0));
    userFindUnique.mockResolvedValue(null);

    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it('takes the role from the account, not from the token', async () => {
    cookieStore.set(COOKIE_NAME, await signToken({ ...ANA, role: 'admin' }, 0));

    await expect(getCurrentUser()).resolves.toMatchObject({ role: 'visitor' });
  });
});

describe('sign out on all devices', () => {
  it('ends every session the account has and clears this browser’s cookie', async () => {
    const token = await signToken(ANA, 0);
    cookieStore.set(COOKIE_NAME, token);

    const response = await logoutEverywhere(
      new Request('https://dondego.test/api/auth/logout-all', { method: 'POST' })
    );

    expect(response.status).toBe(303);
    expect(row.sessionVersion).toBe(1);
    expect(cookieStore.get(COOKIE_NAME)).toBe('');
    // The same token, presented again from another device, is no longer a session.
    headerStore.set('authorization', `Bearer ${token}`);
    await expect(getCurrentUser()).resolves.toBeNull();
  });
});
