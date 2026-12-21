// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Runs the limiter's SQL against a real Postgres. It needs a throwaway local
// database with the migrations applied:
//
//   RATE_LIMIT_TEST_DATABASE_URL=postgresql://…@localhost:5433/<empty db> \
//     npx vitest run tests/unit/rate-limit-postgres.test.ts
//
// Without that variable the suite is skipped; it refuses any host but this
// machine, so it can never write to a shared database.

const url = process.env.RATE_LIMIT_TEST_DATABASE_URL;
const local = (() => {
  if (!url) return false;
  const host = new URL(url).hostname;
  return host === 'localhost' || host === '127.0.0.1';
})();

type Limiter = typeof import('@/lib/rate-limit');

/** A fresh copy of the module: what a second serverless instance would load. */
async function loadInstance(): Promise<Limiter> {
  vi.resetModules();
  return import('@/lib/rate-limit');
}

describe.skipIf(!local)('rate limiting on Postgres', () => {
  const saved = { DATABASE_URL: process.env.DATABASE_URL, RATE_LIMIT_STORE: process.env.RATE_LIMIT_STORE };
  const T0 = Date.now();

  beforeAll(() => {
    process.env.DATABASE_URL = url;
    process.env.RATE_LIMIT_STORE = 'postgres';
  });

  afterAll(async () => {
    const { prisma } = await import('@/lib/prisma');
    await prisma.$disconnect();
    process.env.DATABASE_URL = saved.DATABASE_URL;
    if (saved.RATE_LIMIT_STORE === undefined) delete process.env.RATE_LIMIT_STORE;
    else process.env.RATE_LIMIT_STORE = saved.RATE_LIMIT_STORE;
  });

  it('a budget spent on one server instance is spent on all of them', async () => {
    const ip = `ip-${randomUUID()}`;
    const first = await loadInstance();
    const second = await loadInstance();
    expect(first).not.toBe(second);

    for (let i = 0; i < 10; i++) {
      expect((await first.consumeRateLimit('login_ip', ip, T0)).ok).toBe(true);
    }
    const blocked = await second.consumeRateLimit('login_ip', ip, T0);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBe(6);
  });

  it('parallel requests never take more than the burst', async () => {
    const limiter = await loadInstance();
    const key = `parallel-${randomUUID()}`;
    const results = await Promise.all(
      Array.from({ length: 30 }, () => limiter.consumeRateLimit('login_ip', key, T0))
    );
    expect(results.filter((r) => r.ok)).toHaveLength(10);
  });

  it('refills at the rule rate and survives a clock running backwards', async () => {
    const limiter = await loadInstance();
    const key = `refill-${randomUUID()}`;
    for (let i = 0; i < 10; i++) await limiter.consumeRateLimit('login_ip', key, T0);

    // One token every 6 s for login_ip (10 per minute).
    expect((await limiter.consumeRateLimit('login_ip', key, T0 + 3_000)).ok).toBe(false);
    expect((await limiter.consumeRateLimit('login_ip', key, T0 + 6_000)).ok).toBe(true);
    expect((await limiter.consumeRateLimit('login_ip', key, T0 + 6_000)).ok).toBe(false);
    // An instance whose clock is behind gets no extra tokens from it.
    expect((await limiter.consumeRateLimit('login_ip', key, T0 - 60_000)).ok).toBe(false);
  });

  it('a successful login clears the per-email budget everywhere', async () => {
    const first = await loadInstance();
    const second = await loadInstance();
    const email = `user-${randomUUID()}@example.com`;
    for (let i = 0; i < 15; i++) await first.consumeRateLimit('login_email', email, T0);
    expect((await second.consumeRateLimit('login_email', email, T0)).ok).toBe(false);

    await first.resetRateLimit('login_email', email);
    expect((await second.consumeRateLimit('login_email', email, T0)).ok).toBe(true);
  });

  it('stores neither the email nor the IP', async () => {
    const limiter = await loadInstance();
    const marker = `marker-${randomUUID()}`;
    await limiter.consumeRateLimit('login_email', `${marker}@example.com`, T0);
    await limiter.consumeRateLimit('login_ip', marker, T0);

    const { prisma } = await import('@/lib/prisma');
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM "RateLimitBucket" WHERE "id" LIKE ${`%${marker}%`}`;
    expect(Number(rows[0].n)).toBe(0);
  });
});
