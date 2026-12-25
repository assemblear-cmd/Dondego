import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

// Token-bucket rate limiter for abuse-prone API routes.
//
// Design notes (full rationale in docs/rate-limiting.md):
// - Token bucket: a key may burst up to `limit`, then refills continuously at
//   `limit / windowSec` tokens per second, with an exact Retry-After.
// - The buckets live in Postgres (the RateLimitBucket table), so every
//   serverless instance draws on the same budget. A request costs one
//   statement, an upsert, so parallel requests cannot both take the last
//   token. Unit tests and RATE_LIMIT_STORE=memory use an in-process Map.
// - Keys are stored only as a keyed hash: the table holds no email or IP.
// - Scopes are shared across route variants (web + /api/v1) so an attacker
//   cannot double their budget by alternating endpoints.

export type RateLimitRule = {
  /** Max requests in one full window — also the burst capacity. */
  limit: number;
  /** Window in seconds over which `limit` fully refills. */
  windowSec: number;
};

export const RATE_LIMIT_RULES = {
  // Credential endpoints. Per-IP blunts single-source brute force; the
  // per-email budget blunts distributed attacks on one account and is reset
  // on successful login so real users never accumulate lockout.
  login_ip: { limit: 10, windowSec: 60 },
  login_email: { limit: 15, windowSec: 15 * 60 },
  register_ip: { limit: 10, windowSec: 10 * 60 },
  google_ip: { limit: 20, windowSec: 60 },
  // Authenticated abuse targets: every scan attempt writes a TicketScan row;
  // checkout creates DB orders and Stripe sessions; uploads write files.
  scan_user: { limit: 120, windowSec: 60 },
  checkout_ip: { limit: 10, windowSec: 60 },
  promo_checkout_user: { limit: 10, windowSec: 60 },
  organizer_ticket_user: { limit: 30, windowSec: 60 },
  upload_user: { limit: 20, windowSec: 10 * 60 },
  // Re-sending the address confirmation. Each one spends an outbound email from
  // a small daily quota, and nothing in the product is blocked while the user
  // waits for it, so a handful an hour is plenty.
  email_verification_user: { limit: 5, windowSec: 60 * 60 },
  // Per recipient, whoever asks. The budgets above count who sends; these count
  // the inbox, so no number of accounts or addresses can flood one mailbox.
  verification_email_recipient: { limit: 5, windowSec: 60 * 60 },
  ticket_email_recipient: { limit: 20, windowSec: 60 * 60 },
  // Every order mails its tickets to the buyer address it names.
  checkout_email: { limit: 20, windowSec: 60 * 60 },
  // Password reset. Asking for a link is per source and per address: the
  // address budget caps how many reset emails one inbox can be sent, whoever
  // asks. Setting the password is per source, and the token it needs is 256
  // random bits, so this only keeps the route from being hammered.
  password_reset_ip: { limit: 5, windowSec: 15 * 60 },
  password_reset_email: { limit: 3, windowSec: 60 * 60 },
  password_reset_confirm_ip: { limit: 10, windowSec: 15 * 60 },
  // Blue-check applications land in a human review queue, so the budget is
  // deliberately tiny: a handful a day is more than any honest organizer needs,
  // and it keeps the queue from being flooded.
  org_verification_user: { limit: 5, windowSec: 24 * 60 * 60 },
  // Creating/editing the organization page itself — generous, but bounded so a
  // script cannot churn rows or hammer the slug-collision walk.
  org_write_user: { limit: 30, windowSec: 60 },
  // Browser reports of script-policy violations. A page view sends a few at
  // most; the cap keeps one source from flooding the logs.
  csp_report_ip: { limit: 30, windowSec: 60 },
} as const satisfies Record<string, RateLimitRule>;

export type RateLimitScope = keyof typeof RATE_LIMIT_RULES;

export type RateLimitResult = {
  ok: boolean;
  /** Advisory seconds until the next request would be accepted; 0 when ok. */
  retryAfterSec: number;
  /** Whole tokens left after this call. */
  remaining: number;
};

/** What a store reports for one take: whether it was allowed, tokens left. */
type Take = { allowed: boolean; tokens: number };

type BucketStore = {
  take(id: string, rule: RateLimitRule, now: number): Promise<Take>;
  reset(id: string): Promise<void>;
};

// ---------------------------------------------------------------------------
// Postgres store
// ---------------------------------------------------------------------------

/** Rows idle this long have refilled for every scope and can go. */
const PURGE_AFTER_MS = 2 * 24 * 60 * 60 * 1000;
/** Share of takes that also delete idle rows, so the table stays small. */
const PURGE_CHANCE = 0.005;

const postgresStore: BucketStore = {
  async take(id, rule, now) {
    const limit = rule.limit;
    const ratePerMs = rule.limit / (rule.windowSec * 1000);
    // What the bucket holds now: its stored tokens plus the refill since its
    // last use, capped at the burst size. A clock behind the stored one counts
    // as no time passed.
    const refilled = Prisma.sql`LEAST(${limit}::float8, "RateLimitBucket"."tokens"
      + GREATEST(0, ${now}::bigint - "RateLimitBucket"."updatedAtMs") * ${ratePerMs}::float8)`;
    const rows = await prisma.$queryRaw<{ tokens: number; allowed: boolean }[]>`
      INSERT INTO "RateLimitBucket" ("id", "tokens", "allowed", "updatedAtMs")
      VALUES (${id}, ${limit}::float8 - 1, true, ${now}::bigint)
      ON CONFLICT ("id") DO UPDATE SET
        "allowed" = ${refilled} >= 1,
        "tokens" = ${refilled} - CASE WHEN ${refilled} >= 1 THEN 1 ELSE 0 END,
        "updatedAtMs" = GREATEST("RateLimitBucket"."updatedAtMs", ${now}::bigint)
      RETURNING "tokens", "allowed"`;

    if (Math.random() < PURGE_CHANCE) {
      await prisma.$executeRaw`
        DELETE FROM "RateLimitBucket" WHERE "updatedAtMs" < ${now - PURGE_AFTER_MS}::bigint`.catch(
        () => undefined
      );
    }

    const row = rows[0];
    return { allowed: row.allowed, tokens: Number(row.tokens) };
  },
  async reset(id) {
    await prisma.$executeRaw`DELETE FROM "RateLimitBucket" WHERE "id" = ${id}`;
  },
};

// ---------------------------------------------------------------------------
// In-process store: unit tests, and RATE_LIMIT_STORE=memory
// ---------------------------------------------------------------------------

type Bucket = { tokens: number; updatedAt: number };

const buckets = new Map<string, Bucket>();

// Memory bounds: stale entries are swept periodically, and a hard cap guards
// against floods of unique keys (dropping an entry only re-grants one burst).
const SWEEP_INTERVAL_MS = 60_000;
const MAX_ENTRIES = 100_000;
let lastSweepAt = 0;

function sweep(now: number): void {
  lastSweepAt = now;
  for (const [id, bucket] of buckets) {
    const scope = id.slice(0, id.indexOf(':')) as RateLimitScope;
    const rule = RATE_LIMIT_RULES[scope];
    // A bucket older than its window has fully refilled — identical to no entry.
    if (!rule || now - bucket.updatedAt >= rule.windowSec * 1000) {
      buckets.delete(id);
    }
  }
  if (buckets.size > MAX_ENTRIES) {
    const excess = buckets.size - MAX_ENTRIES;
    let dropped = 0;
    for (const id of buckets.keys()) {
      if (dropped++ >= excess) break;
      buckets.delete(id);
    }
  }
}

const memoryStore: BucketStore = {
  async take(id, rule, now) {
    if (now - lastSweepAt >= SWEEP_INTERVAL_MS || buckets.size >= MAX_ENTRIES) {
      sweep(now);
    }
    const ratePerMs = rule.limit / (rule.windowSec * 1000);
    const existing = buckets.get(id);

    let tokens: number = rule.limit;
    if (existing) {
      // Clamp elapsed at 0 so a backwards clock never drains the bucket further.
      const elapsedMs = Math.max(0, now - existing.updatedAt);
      tokens = Math.min(rule.limit, existing.tokens + elapsedMs * ratePerMs);
    }

    const allowed = tokens >= 1;
    if (allowed) tokens -= 1;
    buckets.set(id, { tokens, updatedAt: now });
    return { allowed, tokens };
  },
  async reset(id) {
    buckets.delete(id);
  },
};

/**
 * Postgres wherever the app has a database, except under unit tests.
 * RATE_LIMIT_STORE (postgres | memory) overrides the choice.
 */
function activeStore(): BucketStore {
  const configured = process.env.RATE_LIMIT_STORE;
  if (configured === 'memory') return memoryStore;
  if (configured === 'postgres') return postgresStore;
  if (process.env.NODE_ENV === 'test' || !process.env.DATABASE_URL) return memoryStore;
  return postgresStore;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

function isDisabled(): boolean {
  const value = process.env.RATE_LIMIT_DISABLED;
  return value === '1' || value === 'true';
}

/**
 * The stored id: the scope in clear, the key as an HMAC under a server secret,
 * so a copy of the table does not reveal which addresses or IPs were limited.
 */
function bucketId(scope: RateLimitScope, key: string): string {
  const secret = process.env.AUTH_SECRET || 'rate-limit';
  const digest = createHmac('sha256', secret).update(`${scope}\0${key}`).digest('hex');
  return `${scope}:${digest.slice(0, 40)}`;
}

/**
 * Consumes one request from the (scope, key) bucket. `now` is injectable so
 * unit tests control time.
 *
 * If the shared store cannot be reached the request is let through: the
 * routes it guards need the same database, and a limiter that failed closed
 * would turn a database hiccup into a site-wide lockout.
 */
export async function consumeRateLimit(
  scope: RateLimitScope,
  key: string,
  now = Date.now()
): Promise<RateLimitResult> {
  const rule = RATE_LIMIT_RULES[scope];
  if (isDisabled()) {
    return { ok: true, retryAfterSec: 0, remaining: rule.limit };
  }

  let take: Take;
  try {
    take = await activeStore().take(bucketId(scope, key), rule, now);
  } catch (error) {
    console.error(
      `[rate-limit] store unavailable for ${scope}; allowing the request:`,
      error instanceof Error ? error.message : error
    );
    return { ok: true, retryAfterSec: 0, remaining: 0 };
  }

  if (!take.allowed) {
    const ratePerMs = rule.limit / (rule.windowSec * 1000);
    const retryAfterSec = Math.max(1, Math.ceil((1 - take.tokens) / ratePerMs / 1000));
    return { ok: false, retryAfterSec, remaining: 0 };
  }
  return { ok: true, retryAfterSec: 0, remaining: Math.floor(take.tokens) };
}

/**
 * Clears one bucket. Used to reset the per-email login budget on a successful
 * login, so legitimate users never accumulate lockout from their own logins.
 */
export async function resetRateLimit(scope: RateLimitScope, key: string): Promise<void> {
  try {
    await activeStore().reset(bucketId(scope, key));
  } catch {
    // The budget refills on its own; a failed reset only delays that.
  }
}

/** Test-only helper: drop every in-process counter. */
export function clearRateLimitStore(): void {
  buckets.clear();
  lastSweepAt = 0;
}

/** Canonical form of an email address used as a rate-limit key. */
export function emailKey(email: string): string {
  return email.trim().toLowerCase();
}

function ipAddress(value: string | null | undefined): string | null {
  const candidate = value?.trim();
  return candidate && isIP(candidate) ? candidate : null;
}

/**
 * Client IP for per-IP keys, read only from what the hosting platform vouches
 * for — never from a value the client can choose.
 *
 * - TRUSTED_IP_HEADER names a header the platform's proxy sets itself (for
 *   example true-client-ip behind Cloudflare); when set, nothing else is read.
 * - On Vercel the edge replaces x-forwarded-for, x-real-ip and
 *   x-vercel-forwarded-for with the address it accepted the connection from.
 * - Elsewhere x-forwarded-for starts with whatever the client sent, and every
 *   proxy appends the address it saw. The client is the entry the outermost
 *   trusted proxy appended: TRUSTED_PROXY_COUNT entries from the right
 *   (default 1).
 *
 * Anything that is not an IP address counts as "unknown".
 */
export function clientIp(headers: Headers, env: NodeJS.ProcessEnv = process.env): string {
  const trustedHeader = env.TRUSTED_IP_HEADER?.trim().toLowerCase();
  if (trustedHeader) {
    return ipAddress(headers.get(trustedHeader)?.split(',')[0]) ?? 'unknown';
  }

  if (env.VERCEL) {
    return (
      ipAddress(headers.get('x-vercel-forwarded-for')?.split(',')[0]) ??
      ipAddress(headers.get('x-real-ip')) ??
      ipAddress(headers.get('x-forwarded-for')?.split(',')[0]) ??
      'unknown'
    );
  }

  const hops = Math.max(1, Number.parseInt(env.TRUSTED_PROXY_COUNT ?? '1', 10) || 1);
  const chain = (headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (chain.length >= hops) return ipAddress(chain[chain.length - hops]) ?? 'unknown';
  return ipAddress(headers.get('x-real-ip')) ?? 'unknown';
}

/** Standard 429 response with an advisory Retry-After header. */
export function tooManyRequests(result: RateLimitResult): NextResponse {
  return NextResponse.json(
    { error: 'Too many requests. Please try again shortly.' },
    { status: 429, headers: { 'Retry-After': String(result.retryAfterSec) } }
  );
}
