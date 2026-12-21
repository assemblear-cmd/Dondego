# Rate limiting

Module: `src/lib/rate-limit.ts` · Table: `RateLimitBucket` · Tests: `tests/unit/rate-limit.test.ts`,
`tests/unit/rate-limit-postgres.test.ts`, `tests/unit/auth-and-email-limits.test.ts`

This document explains the rate-limiting module added to protect abuse-prone
API routes: what it does, the design decisions behind it, and how to extend or
replace it.

## Why

Before this module the API had no throttling. Concretely, that left open:

- **Credential brute force / stuffing** on `POST /api/auth/login` and
  `/api/v1/auth/login` — unlimited password guesses against any email.
- **Mass account creation** on the register endpoints.
- **Google endpoint abuse** — every call runs a JWKS verification and a DB
  lookup.
- **Authenticated write floods** — each `/api/scan` writes a `TicketScan` row,
  each `/api/checkout` and `/api/promotions/checkout` creates DB rows plus a
  Stripe session, and each `/api/uploads/event-cover` writes up to 5 MB to disk.

The goal is a small, dependency-free first line of defence that meaningfully
raises the cost of these attacks without harming legitimate users, and that can
be swapped for a distributed store later without touching the routes.

## What it does

A single function guards a route:

```ts
const limit = await consumeRateLimit('login_ip', clientIp(req.headers));
if (!limit.ok) return tooManyRequests(limit);
```

- `consumeRateLimit(scope, key)` deducts one token from the `(scope, key)`
  bucket and returns `{ ok, retryAfterSec, remaining }`.
- `tooManyRequests(result)` returns a `429` with a `Retry-After` header and the
  shape `{ error: string }` the frontend already understands.
- `clientIp(headers)` derives the per-IP key.
- `resetRateLimit(scope, key)` clears a bucket — used on successful login.

## Architecture

### Algorithm: token bucket

Each `(scope, key)` pair owns a bucket that:

- holds at most `limit` tokens (the **burst** capacity),
- refills **continuously** at `limit / windowSec` tokens per second,
- costs one token per request; at `< 1` token the request is rejected.

Only two numbers are stored per key (`tokens`, `updatedAt`) and refill is
computed lazily on read, so there is no background timer and memory is O(1) per
active key.

Why token bucket over a fixed window counter:

- **No window-edge burst.** A fixed window of "N per minute" lets an attacker
  send N at 00:59 and N at 01:00 — 2N in two seconds. The bucket caps the burst
  at `limit` and then paces strictly.
- **Exact `Retry-After`.** The time to refill one token is
  `(1 - tokens) / rate`, so clients get an honest wait hint.
- **Smooth recovery.** Legitimate users regain one request every
  `windowSec / limit` seconds instead of waiting for a hard window reset.

### Storage: a Postgres table

Buckets live in the `RateLimitBucket` table, so every serverless instance
draws on the same budget. One request costs one statement:

```sql
INSERT INTO "RateLimitBucket" … VALUES (id, limit - 1, true, now)
ON CONFLICT ("id") DO UPDATE SET
  allowed = refilled >= 1,
  tokens  = refilled - (1 if allowed),
  updatedAtMs = GREATEST(updatedAtMs, now)
RETURNING tokens, allowed
```

where `refilled` is the stored tokens plus the refill since `updatedAtMs`,
capped at `limit`. Postgres locks the row for the upsert, so parallel requests
are serialised and never take more than the burst (the Postgres test fires 30
at once at a bucket of 10 and gets exactly 10 through).

- **Keys are not stored in clear.** The row id is the scope plus an HMAC of the
  key under `AUTH_SECRET`, so the table holds no email or IP address.
- **Rows clean themselves up.** About one take in 200 also deletes rows idle for
  two days (every scope has fully refilled by then).
- **Fails open.** If the store cannot be reached the request is allowed and an
  error is logged: the guarded routes need the same database, and a limiter
  that failed closed would turn a database hiccup into a site-wide lockout.
- **Row level security** is on for the table with no policies; the site reaches
  it as the table owner, and no other role can read or write it.

Unit tests (`NODE_ENV=test`) and an app without `DATABASE_URL` use an
in-process `Map` with the same semantics. `RATE_LIMIT_STORE=postgres|memory`
overrides the choice. The Map is bounded by a periodic sweep and a 100k-key cap.

### Keys and scopes

- **Per-IP** (`login_ip`, `register_ip`, `google_ip`, `checkout_ip`) for
  unauthenticated or guest routes. `clientIp` reads only what the hosting
  platform vouches for:
  - `TRUSTED_IP_HEADER`, when set, names the one header to read (for example
    `true-client-ip` behind Cloudflare);
  - on Vercel (`VERCEL` is set) the edge overwrites `x-vercel-forwarded-for`,
    `x-real-ip` and `x-forwarded-for` with the connecting address;
  - elsewhere `x-forwarded-for` starts with whatever the client sent and each
    proxy appends what it saw, so the client is the entry `TRUSTED_PROXY_COUNT`
    places from the right (default 1).

  Anything that is not an IP address counts as `"unknown"`.
- **Per-user** (`scan_user`, `promo_checkout_user`, `upload_user`) for
  authenticated routes, keyed by the session user id — more precise than IP and
  immune to NAT/shared-IP false positives.

Scopes are **shared across route variants.** The web (`/api/auth/login`) and
mobile (`/api/v1/auth/login`) endpoints both consume `login_ip` + `login_email`
with the same keys, so an attacker cannot double their budget by alternating
endpoints. The same holds for the two register routes.

### Two-key defence on login

Login consumes **both** an IP budget and an email budget:

- `login_ip` (10 / min) blunts a single source hammering many accounts.
- `login_email` (15 / 15 min) blunts a distributed attack focused on one
  account, where each request comes from a different IP.

The per-email bucket is **reset on successful login**, so a legitimate user who
signs in normally never accumulates lockout from their own activity — only
failed attempts erode the budget.

An email with no account still costs one bcrypt comparison, against a throwaway
hash made the same way as real ones (`checkPassword` in `src/lib/auth.ts`), so
the response time does not reveal which addresses have accounts.

### Per-recipient email budgets

The per-IP and per-user budgets count who asks; these count the inbox, so no
number of accounts, organizers or IPs can flood one mailbox:

- `verification_email_recipient` — inside `sendVerificationEmail`, so every
  path that mails a confirmation link shares it;
- `ticket_email_recipient` — an organizer mailing a ticket to an address they
  type;
- `checkout_email` — orders naming one buyer address (tickets are mailed there).

Email keys are trimmed and lower-cased (`emailKey`).

## Configured limits

Defined in `RATE_LIMIT_RULES` (`src/lib/rate-limit.ts`):

| Scope                          | Key           | Limit | Window | Guards                          |
| ------------------------------ | ------------- | ----- | ------ | ------------------------------- |
| `login_ip`                     | IP            | 10    | 1 min  | login (web + v1)                |
| `login_email`                  | email         | 15    | 15 min | login (web + v1)                |
| `register_ip`                  | IP            | 10    | 10 min | register (web + v1)             |
| `google_ip`                    | IP            | 20    | 1 min  | Google sign-in                  |
| `scan_user`                    | user id       | 120   | 1 min  | ticket scan (~2/sec sustained)  |
| `checkout_ip`                  | IP            | 10    | 1 min  | ticket checkout                 |
| `checkout_email`               | buyer email   | 20    | 1 h    | ticket checkout                 |
| `promo_checkout_user`          | user id       | 10    | 1 min  | promotion checkout              |
| `organizer_ticket_user`        | user id       | 30    | 1 min  | organizer ticket issue / email  |
| `ticket_email_recipient`       | recipient     | 20    | 1 h    | organizer ticket email          |
| `upload_user`                  | user id       | 20    | 10 min | uploads                         |
| `email_verification_user`      | user id       | 5     | 1 h    | resend confirmation             |
| `verification_email_recipient` | recipient     | 5     | 1 h    | every confirmation email        |
| `org_verification_user`        | user id       | 5     | 1 day  | blue-check applications         |
| `org_write_user`               | user id       | 30    | 1 min  | organization page writes        |

Limits are intentionally generous for humans and tight against scripts. Adjust
by editing `RATE_LIMIT_RULES` — the scope keys and route wiring stay unchanged.

## Behaviour on the wire

A blocked request returns:

```
HTTP/1.1 429 Too Many Requests
Retry-After: 6

{"error":"Too many requests. Please try again shortly."}
```

`Retry-After` is the whole number of seconds until one token refills.

## Disabling for tests and load runs

Set `RATE_LIMIT_DISABLED=1` to make `consumeRateLimit` a no-op. The Playwright
config sets this on its dev server (all e2e traffic shares one IP, which would
otherwise make the suite order-dependent). **Never enable it in production.**

## Testing

- `tests/unit/rate-limit.test.ts` injects a fixed `now` and runs the in-process
  store: burst, exact `retryAfterSec`/`remaining`, refill, key and scope
  isolation, backwards clocks, reset, the disable switch; `clientIp` for each
  platform rule and forged headers; and, against a mocked Prisma, that the
  Postgres store sends one upsert keyed by a hash and fails open.
- `tests/unit/rate-limit-postgres.test.ts` runs the real SQL. It is skipped
  unless `RATE_LIMIT_TEST_DATABASE_URL` points at a throwaway database on
  localhost with the migrations applied (`prisma migrate deploy`). It checks
  that two module instances share one budget, that 30 parallel requests get
  exactly 10 through, refill and backwards clocks, reset across instances, and
  that no key is stored in clear.
- `tests/unit/auth-and-email-limits.test.ts` covers the bcrypt work on unknown
  emails and the three per-recipient budgets through the real routes.

## Replacing the store

Only `src/lib/rate-limit.ts` changes: implement `BucketStore` (`take`,
`reset`) for the new backend — for Redis, a Lua script keeps the
read-modify-write atomic — and return it from `activeStore()`. Routes depend
only on `consumeRateLimit`, `resetRateLimit`, `clientIp`, `emailKey` and
`tooManyRequests`.

## Known limitations

- **One database round trip per limited request** (a few milliseconds from the
  Vercel region to the database).
- **Not a WAF.** This is application-level throttling, not DDoS protection.
  Volumetric attacks belong at the edge/CDN.
