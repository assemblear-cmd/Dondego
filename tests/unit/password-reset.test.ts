// "Forgot your password?" A link is single-use and short-lived, the database
// keeps only a hash of it, setting the password ends every session the account
// had, and nothing the form answers tells the asker whether an address has an
// account.
const { db, sendPasswordResetEmail, pendingAfter } = vi.hoisted(() => {
  type Token = {
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    usedAt: Date | null;
  };
  type Account = { id: string; email: string; passwordHash: string; sessionVersion: number };
  return {
    db: { users: [] as Account[], tokens: [] as Token[] },
    sendPasswordResetEmail: vi.fn(),
    pendingAfter: [] as Array<() => Promise<void>>,
  };
});

vi.mock('@/lib/prisma', () => {
  type Where = {
    id?: string;
    userId?: string;
    usedAt?: null;
    expiresAt?: { gt: Date };
  };
  const matches = (token: (typeof db.tokens)[number], where: Where) =>
    (where.id === undefined || token.id === where.id) &&
    (where.userId === undefined || token.userId === where.userId) &&
    (where.usedAt !== null || token.usedAt === null) &&
    (where.expiresAt === undefined || token.expiresAt > where.expiresAt.gt);

  const client = {
    user: {
      findFirst: async ({ where }: { where: { email: { equals: string } } }) =>
        db.users.find((u) => u.email.toLowerCase() === where.email.equals.toLowerCase()) ?? null,
      findUnique: async ({ where }: { where: { id: string } }) =>
        db.users.find((u) => u.id === where.id) ?? null,
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { passwordHash?: string; sessionVersion?: { increment: number } };
      }) => {
        const user = db.users.find((u) => u.id === where.id)!;
        if (data.passwordHash) user.passwordHash = data.passwordHash;
        if (data.sessionVersion) user.sessionVersion += data.sessionVersion.increment;
        return { ...user };
      },
    },
    passwordResetToken: {
      findUnique: async ({ where }: { where: { tokenHash: string } }) =>
        db.tokens.find((t) => t.tokenHash === where.tokenHash) ?? null,
      // Synchronous inside, like a row-locked UPDATE: of two concurrent calls,
      // the second sees what the first wrote.
      updateMany: async ({ where, data }: { where: Where; data: { usedAt: Date } }) => {
        let count = 0;
        for (const token of db.tokens) {
          if (matches(token, where)) {
            token.usedAt = data.usedAt;
            count += 1;
          }
        }
        return { count };
      },
      create: async ({ data }: { data: Omit<(typeof db.tokens)[number], 'id' | 'usedAt'> }) => {
        const token = { id: `tok_${db.tokens.length + 1}`, usedAt: null, ...data };
        db.tokens.push(token);
        return token;
      },
    },
    $transaction: async (work: unknown) =>
      typeof work === 'function'
        ? (work as (tx: unknown) => Promise<unknown>)(client)
        : Promise.all(work as Promise<unknown>[]),
  };
  return { prisma: client };
});

vi.mock('@/lib/email/password-reset-email', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/email/password-reset-email')>()),
  sendPasswordResetEmail,
}));

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (task: () => Promise<void>) => {
    pendingAfter.push(task);
  },
}));

vi.mock('next/headers', () => ({
  cookies: async () => ({ set: () => undefined, get: () => undefined }),
  headers: async () => ({ get: () => null }),
}));

import { NextRequest } from 'next/server';
import { verifyPassword } from '@/lib/auth';
import {
  PASSWORD_RESET_COOKIE,
  PASSWORD_RESET_TTL_MS,
  hashPasswordResetToken,
  requestPasswordReset,
  resetPassword,
} from '@/lib/password-reset';
import { clearRateLimitStore } from '@/lib/rate-limit';
import { POST as requestRoute } from '@/app/api/auth/password-reset/request/route';
import { GET as linkRoute } from '@/app/api/auth/password-reset/link/route';
import { POST as confirmRoute } from '@/app/api/auth/password-reset/confirm/route';

const NOW = new Date('2026-12-21T12:00:00Z');

function sentToken(): string {
  const [, token] = sendPasswordResetEmail.mock.calls.at(-1) as [string, string];
  return token;
}

async function runAfter(): Promise<void> {
  while (pendingAfter.length) await pendingAfter.shift()!();
}

beforeEach(() => {
  db.users.length = 0;
  db.tokens.length = 0;
  db.users.push({
    id: 'usr_ana',
    email: 'ana@example.com',
    passwordHash: 'hash-of-the-old-password',
    sessionVersion: 0,
  });
  pendingAfter.length = 0;
  sendPasswordResetEmail.mockReset().mockResolvedValue(true);
  clearRateLimitStore();
});

describe('asking for a link', () => {
  it('mails a link to an existing account and stores only a hash of it', async () => {
    await requestPasswordReset('Ana@Example.com', NOW);

    expect(sendPasswordResetEmail).toHaveBeenCalledWith('ana@example.com', expect.any(String));
    const token = sentToken();
    expect(db.tokens).toHaveLength(1);
    expect(db.tokens[0].tokenHash).toBe(hashPasswordResetToken(token));
    expect(db.tokens[0].tokenHash).not.toContain(token);
    expect(db.tokens[0].expiresAt.getTime() - NOW.getTime()).toBe(PASSWORD_RESET_TTL_MS);
    expect(PASSWORD_RESET_TTL_MS).toBeGreaterThanOrEqual(30 * 60 * 1000);
    expect(PASSWORD_RESET_TTL_MS).toBeLessThanOrEqual(60 * 60 * 1000);
  });

  it('does nothing for an address without an account', async () => {
    await requestPasswordReset('nobody@example.com', NOW);

    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
    expect(db.tokens).toHaveLength(0);
  });
});

describe('setting the new password', () => {
  it('sets the password and ends every session the account had', async () => {
    await requestPasswordReset('ana@example.com', NOW);

    await expect(resetPassword(sentToken(), 'a brand new password', NOW)).resolves.toBe('reset');

    const ana = db.users[0];
    expect(await verifyPassword('a brand new password', ana.passwordHash)).toBe(true);
    expect(ana.sessionVersion).toBe(1);
  });

  it('works only once', async () => {
    await requestPasswordReset('ana@example.com', NOW);
    const token = sentToken();

    await expect(resetPassword(token, 'first new password', NOW)).resolves.toBe('reset');
    await expect(resetPassword(token, 'second new password', NOW)).resolves.toBe('invalid');
    expect(await verifyPassword('first new password', db.users[0].passwordHash)).toBe(true);
  });

  it('works only once even when the same link is submitted twice at once', async () => {
    await requestPasswordReset('ana@example.com', NOW);
    const token = sentToken();

    const outcomes = await Promise.all([
      resetPassword(token, 'one new password', NOW),
      resetPassword(token, 'another new password', NOW),
    ]);

    expect(outcomes.sort()).toEqual(['invalid', 'reset']);
    expect(db.users[0].sessionVersion).toBe(1);
  });

  it('stops working once it expires', async () => {
    await requestPasswordReset('ana@example.com', NOW);
    const later = new Date(NOW.getTime() + PASSWORD_RESET_TTL_MS + 1000);

    await expect(resetPassword(sentToken(), 'too late a password', later)).resolves.toBe('invalid');
    expect(db.users[0].passwordHash).toBe('hash-of-the-old-password');
    expect(db.users[0].sessionVersion).toBe(0);
  });

  it('retires an older link when a newer one is asked for', async () => {
    await requestPasswordReset('ana@example.com', NOW);
    const first = sentToken();
    await requestPasswordReset('ana@example.com', NOW);

    await expect(resetPassword(first, 'from the first link', NOW)).resolves.toBe('invalid');
    await expect(resetPassword(sentToken(), 'from the second link', NOW)).resolves.toBe('reset');
  });

  it('refuses a token nobody issued', async () => {
    await expect(resetPassword('x'.repeat(43), 'a guess at a token', NOW)).resolves.toBe('invalid');
    await expect(resetPassword('', 'no token at all', NOW)).resolves.toBe('invalid');
  });
});

describe('the request route', () => {
  const ask = (email: string, ip = '203.0.113.7') =>
    requestRoute(
      new Request('https://dondego.test/api/auth/password-reset/request', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
        body: JSON.stringify({ email }),
      })
    );

  it('answers an existing and an unknown address the same way', async () => {
    const known = await ask('ana@example.com');
    const unknown = await ask('nobody@example.com');

    expect(unknown.status).toBe(known.status);
    expect(await unknown.text()).toBe(await known.text());
    // The lookup happens after the answer has gone.
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
    await runAfter();
    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(1);
    expect(sendPasswordResetEmail).toHaveBeenCalledWith('ana@example.com', expect.any(String));
  });

  it('stops mailing one address after a few links, without saying so', async () => {
    const answers = [];
    for (let i = 0; i < 4; i += 1) {
      answers.push(await ask('ana@example.com', `203.0.113.${i + 10}`));
    }
    await runAfter();

    expect(new Set(answers.map((r) => r.status))).toEqual(new Set([202]));
    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(3);
  });
});

describe('the link and confirm routes', () => {
  it('moves the token out of the address and into a cookie only the reset routes get', async () => {
    await requestPasswordReset('ana@example.com', NOW);
    const token = sentToken();

    const response = await linkRoute(
      new Request(`https://dondego.test/api/auth/password-reset/link?token=${token}`)
    );

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('https://dondego.test/reset-password');
    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toContain(`${PASSWORD_RESET_COOKIE}=${token}`);
    expect(cookie).toContain('Path=/api/auth/password-reset');
    expect(cookie).toContain('HttpOnly');
  });

  it('sets the password from the cookie once and refuses it the second time', async () => {
    await requestPasswordReset('ana@example.com');
    const token = sentToken();
    const confirm = () =>
      confirmRoute(
        new NextRequest('https://dondego.test/api/auth/password-reset/confirm', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            cookie: `${PASSWORD_RESET_COOKIE}=${token}`,
          },
          body: JSON.stringify({ password: 'a brand new password' }),
        })
      );

    expect((await confirm()).status).toBe(200);
    expect((await confirm()).status).toBe(400);
    expect(db.users[0].sessionVersion).toBe(1);
  });
});
