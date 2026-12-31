# Moving the site off Vercel, onto Render's free plan

## Why

Vercel answered every hostname with `HTTP 402` and `x-vercel-error:
DEPLOYMENT_DISABLED` — the deployment was switched off at the account level, not
by anything in this repository. The account is on the Hobby plan, which is free
but **non-commercial**, and this site sells tickets through Stripe. So the block
is not something a smaller bill or less traffic would lift: on Vercel, this site
has to be on a paid plan.

What was never broken: the code (`main` still builds), the production database on
Supabase, and the scrapers and Telegram poster that run in GitHub Actions. Only
the web host had to change.

Render's free plan allows commercial use, gives one web service a custom domain
and managed TLS, and bills nothing. What it costs instead is in **Known limits**
below — read that section before promising anyone an SLA.

## What changed in the repository

- `scripts/deploy-build.sh` — the build, with `prisma migrate deploy` gated on
  "is this a real production deploy" rather than on `VERCEL_ENV`. Render says
  `RENDER=true`, and marks preview services with `IS_PULL_REQUEST`, which must
  never migrate production.
- `render.yaml` — the blueprint. No credentials: every secret is `sync: false`,
  so Render asks once and keeps the value itself.
- `src/lib/storage/objectStore.ts` — uploads now go to Supabase Storage.
  `@vercel/blob` is gone. This is not cosmetic: Render's filesystem is wiped on
  every restart and spin-down, so a poster written to disk would appear to save
  and then vanish.
- `.github/workflows/scrape.yml`, `.github/workflows/ticket-emails.yml` — the
  three crons that `vercel.json` used to declare. They had not run since
  2026-09-03, which is why the listings were showing September.
- `src/app/api/cron/revalidate/route.ts` — scraping now happens on a runner, so
  something has to tell the site its cached listings are stale.

## Steps

### 1. A bucket for uploads

In the Supabase project that already holds the database: **Storage → New
bucket**, name `uploads`, and make it **public**. Keys are random, and
verification documents are only ever handed out through the auth-gated route —
the same arrangement Vercel Blob had.

### 2. The service

In Render: **New → Blueprint**, pick this repository. It reads `render.yaml` and
asks for every `sync: false` value. Fill them all in *before* the first build:
the build prerenders pages that query the database, so a build without
`DATABASE_URL` fails outright.

Values to have ready (take them from `.env.prod.local`):

| Variable | Note |
| --- | --- |
| `DATABASE_URL` | the pooled Supabase URL, `?pgbouncer=true&connection_limit=1` |
| `DATABASE_URL_UNPOOLED` | port 5432, for `prisma migrate deploy` |
| `AUTH_SECRET`, `CRON_SECRET` | as they are now |
| `APP_URL`, `NEXT_PUBLIC_SITE_URL` | `https://dondego.cl` |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | project URL and service-role key |
| `RESEND_API_KEY`, `EMAIL_FROM` | mail |
| `GOOGLE_CLIENT_ID` | sign-in with Google |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | payments |

### 3. The domain

Render: **Settings → Custom Domains → Add `dondego.cl`** (and `www`), then point
DNS at what Render shows. Remove the domain from the Vercel project first, or
Vercel keeps answering for it.

While DNS propagates, the service is reachable at its `onrender.com` address.

### 4. Two things that know the old URL

- **Stripe**: the webhook endpoint points at the Vercel URL. Create a new
  endpoint for `https://dondego.cl/api/webhooks/stripe` and put its signing
  secret into `STRIPE_WEBHOOK_SECRET`. Until this is done, a paid ticket is
  charged and never issued — the webhook is the payment's source of truth.
- **Google sign-in**: add the new origin to the OAuth client's authorized
  origins.

### 5. The crons

Repository **secrets** (Settings → Secrets and variables → Actions):
`DATABASE_URL` and `CRON_SECRET` — `DATABASE_URL` is already there for the
Telegram poster. Repository **variable**: `SITE_URL` = `https://dondego.cl`.

Then run **Scrape sources** by hand once (workflow_dispatch) and check that the
listings move off September.

> The repository token here has no `workflow` scope, so the two new workflow
> files cannot be pushed with the rest. Paste them through GitHub's web editor,
> then confirm with `gh api repos/:owner/:repo/contents/.github/workflows`.

### 6. Keeping it awake (optional)

A free service spins down after 15 idle minutes and takes about a minute to
answer the next request. A free uptime monitor (UptimeRobot and similar) pinging
`/` every 5 minutes keeps it warm, which fits: 750 free instance-hours a month
covers 744 hours of always-on, with six to spare. Watch that number — exhausting
it suspends the service until the first of the next month.

## Known limits

- **Spin-down.** 15 idle minutes, ~1 minute to wake. Pinging hides it.
- **0.1 CPU, 512 MB.** Fine for serving pages; this is why scraping moved to a
  runner, and why nothing heavy should move back into a request.
- **Ephemeral disk.** Nothing may be written to disk and expected to survive.
  That is what the object store is for.
- **A deploy can hand out an empty file.** While one version replaced another on
  2026-12-31, a stylesheet was answered with a 200, no body and a year of
  caching, and that browser showed the site unstyled from then on; neither a
  reload nor a new deploy of the same code replaces such a file. Next.js did not
  produce it in a local test of starting and stopping under load, so the likely
  source is Render's routing. `src/lib/asset-guard.ts` makes the page repair
  itself.
- **Bandwidth and build minutes** are workspace-wide. Exhaust them with no card
  on file and Render suspends free services for the rest of the month rather
  than billing — the same shape of outage as the one this move is fixing, so it
  is worth watching rather than assuming.
- Render's own docs say not to use free instances for production. Treat this as
  the site being back up, not as the site being on solid ground.
