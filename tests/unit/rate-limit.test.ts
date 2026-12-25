import { prisma } from '@/lib/prisma';
import {
  RATE_LIMIT_RULES,
  clearRateLimitStore,
  clientIp,
  consumeRateLimit,
  resetRateLimit,
} from '@/lib/rate-limit';

vi.mock('@/lib/prisma', () => ({
  prisma: { $queryRaw: vi.fn(), $executeRaw: vi.fn() },
}));

// The limiter is a token bucket: burst up to `limit`, refill at
// `limit / windowSec` tokens per second. Tests inject `now` to control time.

const T0 = 1_700_000_000_000; // fixed base timestamp

beforeEach(() => {
  clearRateLimitStore();
  delete process.env.RATE_LIMIT_DISABLED;
});

// ---------------------------------------------------------------------------
// consumeRateLimit — burst and blocking
// ---------------------------------------------------------------------------
describe('consumeRateLimit', () => {
  const rule = RATE_LIMIT_RULES.login_ip; // 10 per 60s

  it('allows a full burst up to the limit', async () => {
    for (let i = 0; i < rule.limit; i++) {
      expect((await consumeRateLimit('login_ip', '1.2.3.4', T0)).ok).toBe(true);
    }
  });

  it('blocks the request right after the burst is exhausted', async () => {
    for (let i = 0; i < rule.limit; i++) {
      await consumeRateLimit('login_ip', '1.2.3.4', T0);
    }
    const result = await consumeRateLimit('login_ip', '1.2.3.4', T0);
    expect(result.ok).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it('reports remaining tokens as the burst is consumed', async () => {
    const first = await consumeRateLimit('login_ip', '1.2.3.4', T0);
    expect(first.remaining).toBe(rule.limit - 1);
    const second = await consumeRateLimit('login_ip', '1.2.3.4', T0);
    expect(second.remaining).toBe(rule.limit - 2);
  });

  it('computes an exact advisory retryAfterSec when blocked', async () => {
    for (let i = 0; i < rule.limit; i++) {
      await consumeRateLimit('login_ip', '1.2.3.4', T0);
    }
    const blocked = await consumeRateLimit('login_ip', '1.2.3.4', T0);
    // One token refills in windowSec / limit = 60/10 = 6 seconds.
    expect(blocked.retryAfterSec).toBe(rule.windowSec / rule.limit);
  });

  it('refills one token after windowSec/limit seconds — one request passes, the next blocks', async () => {
    for (let i = 0; i < rule.limit; i++) {
      await consumeRateLimit('login_ip', '1.2.3.4', T0);
    }
    const oneTokenMs = (rule.windowSec / rule.limit) * 1000;
    expect((await consumeRateLimit('login_ip', '1.2.3.4', T0 + oneTokenMs)).ok).toBe(true);
    expect((await consumeRateLimit('login_ip', '1.2.3.4', T0 + oneTokenMs)).ok).toBe(false);
  });

  it('fully refills after a whole window and allows a new burst', async () => {
    for (let i = 0; i <= rule.limit; i++) {
      await consumeRateLimit('login_ip', '1.2.3.4', T0);
    }
    const later = T0 + rule.windowSec * 1000;
    for (let i = 0; i < rule.limit; i++) {
      expect((await consumeRateLimit('login_ip', '1.2.3.4', later)).ok).toBe(true);
    }
    expect((await consumeRateLimit('login_ip', '1.2.3.4', later)).ok).toBe(false);
  });

  it('never refills above the burst capacity', async () => {
    await consumeRateLimit('login_ip', '1.2.3.4', T0);
    // A very long quiet period must not bank more than `limit` tokens.
    const muchLater = T0 + 100 * rule.windowSec * 1000;
    for (let i = 0; i < rule.limit; i++) {
      expect((await consumeRateLimit('login_ip', '1.2.3.4', muchLater)).ok).toBe(true);
    }
    expect((await consumeRateLimit('login_ip', '1.2.3.4', muchLater)).ok).toBe(false);
  });

  it('tracks keys independently', async () => {
    for (let i = 0; i <= rule.limit; i++) {
      await consumeRateLimit('login_ip', 'attacker', T0);
    }
    expect((await consumeRateLimit('login_ip', 'attacker', T0)).ok).toBe(false);
    expect((await consumeRateLimit('login_ip', 'bystander', T0)).ok).toBe(true);
  });

  it('tracks scopes independently for the same key', async () => {
    for (let i = 0; i <= rule.limit; i++) {
      await consumeRateLimit('login_ip', '1.2.3.4', T0);
    }
    expect((await consumeRateLimit('login_ip', '1.2.3.4', T0)).ok).toBe(false);
    expect((await consumeRateLimit('register_ip', '1.2.3.4', T0)).ok).toBe(true);
  });

  it('survives a backwards clock without draining the bucket further', async () => {
    await consumeRateLimit('login_ip', '1.2.3.4', T0);
    const result = await consumeRateLimit('login_ip', '1.2.3.4', T0 - 60_000);
    expect(result.ok).toBe(true);
    expect(result.remaining).toBe(rule.limit - 2);
  });

  it('is a no-op when RATE_LIMIT_DISABLED=1', async () => {
    process.env.RATE_LIMIT_DISABLED = '1';
    for (let i = 0; i < rule.limit * 3; i++) {
      expect((await consumeRateLimit('login_ip', '1.2.3.4', T0)).ok).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// resetRateLimit
// ---------------------------------------------------------------------------
describe('resetRateLimit', () => {
  it('restores the full burst for the key (successful-login reset)', async () => {
    const rule = RATE_LIMIT_RULES.login_email;
    for (let i = 0; i <= rule.limit; i++) {
      await consumeRateLimit('login_email', 'user@example.com', T0);
    }
    expect((await consumeRateLimit('login_email', 'user@example.com', T0)).ok).toBe(false);

    await resetRateLimit('login_email', 'user@example.com');
    expect((await consumeRateLimit('login_email', 'user@example.com', T0)).ok).toBe(true);
  });

  it('does not affect other keys in the same scope', async () => {
    await consumeRateLimit('login_email', 'a@example.com', T0);
    await consumeRateLimit('login_email', 'b@example.com', T0);
    await resetRateLimit('login_email', 'a@example.com');
    const b = await consumeRateLimit('login_email', 'b@example.com', T0);
    expect(b.remaining).toBe(RATE_LIMIT_RULES.login_email.limit - 2);
  });
});

// ---------------------------------------------------------------------------
// clientIp — only what the platform vouches for
// ---------------------------------------------------------------------------
describe('clientIp', () => {
  const env = (vars: Record<string, string> = {}) => vars as NodeJS.ProcessEnv;

  it('behind one proxy, takes the entry that proxy appended, not what the client sent', () => {
    // The client sent "x-forwarded-for: 1.1.1.1"; the proxy appended the real address.
    const headers = new Headers({ 'x-forwarded-for': '1.1.1.1, 203.0.113.7' });
    expect(clientIp(headers, env())).toBe('203.0.113.7');
  });

  it('a client rotating a forged prefix still lands in one bucket', () => {
    const forged = ['9.9.9.1', '9.9.9.2', '9.9.9.3'].map((fake) =>
      clientIp(new Headers({ 'x-forwarded-for': `${fake}, 203.0.113.7` }), env())
    );
    expect(new Set(forged)).toEqual(new Set(['203.0.113.7']));
  });

  it('counts TRUSTED_PROXY_COUNT entries from the right', () => {
    const headers = new Headers({ 'x-forwarded-for': '1.1.1.1, 203.0.113.7, 10.0.0.2' });
    expect(clientIp(headers, env({ TRUSTED_PROXY_COUNT: '2' }))).toBe('203.0.113.7');
  });

  it('on Vercel reads the headers the edge sets', () => {
    const vercel = env({ VERCEL: '1' });
    expect(
      clientIp(new Headers({ 'x-vercel-forwarded-for': '203.0.113.7', 'x-forwarded-for': '203.0.113.7' }), vercel)
    ).toBe('203.0.113.7');
    expect(clientIp(new Headers({ 'x-real-ip': '198.51.100.2' }), vercel)).toBe('198.51.100.2');
  });

  it('with TRUSTED_IP_HEADER reads that header and nothing else', () => {
    const cloudflare = env({ TRUSTED_IP_HEADER: 'True-Client-IP' });
    const headers = new Headers({ 'true-client-ip': '203.0.113.7', 'x-forwarded-for': '1.1.1.1' });
    expect(clientIp(headers, cloudflare)).toBe('203.0.113.7');
    expect(clientIp(new Headers({ 'x-forwarded-for': '1.1.1.1' }), cloudflare)).toBe('unknown');
  });

  it('accepts IPv6 addresses', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '2001:db8::7' }), env())).toBe('2001:db8::7');
  });

  it('treats anything that is not an IP address as unknown', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': 'attacker-chosen-key' }), env())).toBe('unknown');
    expect(clientIp(new Headers({ 'x-real-ip': '<script>' }), env())).toBe('unknown');
    expect(clientIp(new Headers(), env())).toBe('unknown');
  });

  it('falls back to x-real-ip when there is no forwarded chain', () => {
    expect(clientIp(new Headers({ 'x-real-ip': '198.51.100.2' }), env())).toBe('198.51.100.2');
  });
});

// ---------------------------------------------------------------------------
// The shared store
// ---------------------------------------------------------------------------
describe('Postgres store', () => {
  afterEach(() => {
    delete process.env.RATE_LIMIT_STORE;
    vi.mocked(prisma.$queryRaw).mockReset();
  });

  it('takes a token with one statement, keyed by a hash rather than the email', async () => {
    process.env.RATE_LIMIT_STORE = 'postgres';
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ tokens: 14, allowed: true }] as never);

    const result = await consumeRateLimit('login_email', 'Victim@Example.com', T0);

    expect(result).toEqual({ ok: true, retryAfterSec: 0, remaining: 14 });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = vi.mocked(prisma.$queryRaw).mock.calls[0] as unknown as [TemplateStringsArray, ...unknown[]];
    expect(strings.join('?')).toContain('ON CONFLICT ("id") DO UPDATE');
    const id = values[0] as string;
    expect(id).toMatch(/^login_email:[0-9a-f]{40}$/);
    expect(JSON.stringify(values).toLowerCase()).not.toContain('victim');
  });

  it('reports a refusal with the time until the next token', async () => {
    process.env.RATE_LIMIT_STORE = 'postgres';
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ tokens: 0.5, allowed: false }] as never);

    const result = await consumeRateLimit('login_ip', '203.0.113.7', T0);
    // login_ip refills one token every 6 s; half a token is 3 s away.
    expect(result).toEqual({ ok: false, retryAfterSec: 3, remaining: 0 });
  });

  it('lets the request through when the database cannot be reached', async () => {
    process.env.RATE_LIMIT_STORE = 'postgres';
    vi.mocked(prisma.$queryRaw).mockRejectedValue(new Error('connection refused'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const result = await consumeRateLimit('login_ip', '203.0.113.7', T0);
    expect(result.ok).toBe(true);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
