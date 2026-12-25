// @vitest-environment node
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestPasswordReset, resetPassword } from '@/lib/password-reset';
import { clearRateLimitStore } from '@/lib/rate-limit';
import { POST as requestReset } from '@/app/api/auth/password-reset/request/route';
import { POST as confirmReset } from '@/app/api/auth/password-reset/confirm/route';

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  // Run deferred work inline so the test can see whether a link was issued.
  after: (task: () => unknown) => task(),
}));
vi.mock('@/lib/password-reset', () => ({
  PASSWORD_RESET_COOKIE: 'pw_reset',
  PASSWORD_RESET_COOKIE_PATH: '/',
  requestPasswordReset: vi.fn(async () => undefined),
  resetPassword: vi.fn(async () => 'invalid'),
}));
vi.mock('@/lib/auth', () => ({ clearAuthCookie: vi.fn(async () => undefined) }));

beforeEach(() => {
  clearRateLimitStore();
  vi.clearAllMocks();
});

function post(url: string, body: unknown, ip: string) {
  return new NextRequest(url, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
  });
}

const REQUEST_URL = 'http://localhost/api/auth/password-reset/request';
const CONFIRM_URL = 'http://localhost/api/auth/password-reset/confirm';

describe('password reset rate limits', () => {
  it('asking for links is capped per source address', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await requestReset(post(REQUEST_URL, { email: `user${i}@example.com` }, '203.0.113.9'));
      statuses.push(res.status);
    }
    expect(statuses).toEqual([202, 202, 202, 202, 202, 429]);
  });

  it('one inbox gets at most three links an hour, however the address is spelled', async () => {
    const spellings = ['victim@example.com', 'Victim@Example.com', 'VICTIM@example.com', 'victim@EXAMPLE.com'];
    for (const [i, email] of spellings.entries()) {
      const res = await requestReset(post(REQUEST_URL, { email }, `198.51.100.${i + 1}`));
      // The answer never changes, so it does not reveal the budget.
      expect(res.status).toBe(202);
    }
    expect(requestPasswordReset).toHaveBeenCalledTimes(3);
  });

  it('setting the password is capped per source address', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await confirmReset(post(CONFIRM_URL, { password: 'Example-pass-123!' }, '203.0.113.10'));
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 400)).toBe(true);
    expect(statuses[10]).toBe(429);
    expect(resetPassword).toHaveBeenCalledTimes(10);
  });
});
