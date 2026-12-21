# Moving the database to another provider

Written on 2026-08-27, the day the site went down: the Neon project exhausted
its compute-time quota and suspended the compute, so every query — pooled and
direct alike — came back with

```
ERROR: Your account or project has exceeded the compute time quota.
```

Every `force-dynamic` page then threw, and dondego.cl served
`Application error: a server-side exception has occurred`. What kept answering
was only what never reaches the database: `/api/v1/config`, `/login`, and
`/api/v1/categories`, which was frozen into the build output at deploy time.

## The constraint that decides the order of everything below

**A dump needs the compute the quota suspended.** `pg_dump` is an ordinary
client: with the compute suspended it fails exactly like the site does. So the
data cannot leave Neon until the compute runs again, which happens when either

- the plan is upgraded (minutes), or
- the quota resets with the next billing period (the 1st, for a period that
  starts then).

Nothing in this repository can shorten that. Plan the move around it.

## Two ways through

### Path A — restore the compute, then move with everything intact

Highest fidelity, and the only one that keeps accounts, orders, tickets and the
ledger. Requires the compute to be running first.

1. Restore compute (upgrade, or wait for the reset).
2. Dump, using the **direct** (unpooled) connection — `pg_dump` cannot run
   through a transaction-mode pooler:
   ```bash
   pg_dump "$DATABASE_URL_UNPOOLED" --no-owner --no-privileges -Fc -f dondego.dump
   ```
3. Create the new Postgres project, then load it:
   ```bash
   pg_restore --no-owner --no-privileges -d "$NEW_DIRECT_URL" dondego.dump
   ```
4. Point the app at it (see *Switching the app over*).

### Path B — stand up an empty database now, backfill the accounts later

Brings the public site back **today**, without waiting on the quota. It works
because most of what the site shows is reproducible: the catalogue is scraped
daily, and the venue list is seeded from the repository.

What comes back by itself: theaters, sources, shows, categories, prices.
What does **not**: users, organizations, native events, tickets, orders,
payouts, the ledger. Those exist only in the Neon dump, and can be loaded into
the new database later — the ids are cuids, so nothing collides on the merge.

```bash
# against the new database
npx prisma migrate deploy     # schema from prisma/migrations (0_init + later)
npm run db:sync-theaters      # venues and their sources
npm run db:sync-commerce      # homepage tiles + the admin account
npm run db:scrape             # fills the catalogue; takes a few minutes
```

Do **not** reach for `prisma db push` here. The production schema has been
under Prisma Migrate since 2026-08-17 and `migrate deploy` is what reproduces
it; `db push` would desynchronize the migration history on a fresh database.

On Supabase, `migrate deploy` also closes a door the provider leaves open. A
new Supabase project grants every table in `public` to its Data API roles,
`anon` and `authenticated`, with row level security off — and this site never
uses that API. The migration `close_public_schema_to_api_roles` takes those
grants away, for existing tables and for ones created later, and turns row
level security on; nothing needs running by hand. To confirm it on a new
project, its security advisor should report no "RLS disabled in public". On a
Postgres without those two roles the migration does nothing.

If you take Path B, still take the dump once the compute returns — it is the
only copy of the accounts.

#### Rehearsed on a fresh database, 2026-08-27

Path B was run end to end against an empty local Postgres before being used in
anger, so the numbers below are measured rather than expected:

| Step | Result |
| --- | --- |
| `prisma migrate deploy` | both migrations applied to an empty database; `0_init` is a real baseline (738 lines, 25 tables) and the schema has no drift — 26 models, 26 tables |
| `db:sync-theaters` | 200 venues created |
| `db:sync-commerce` | 7 homepage tiles, 4 promo services, admin account |
| `db:scrape` | **839 events** from 200 sources in 263 s; 17 sources failed (403s and timeouts from the ticketeras that have no JSON-LD — the known ones) |

The site then served a homepage with real events, and `/api/v1/events`,
`/api/v1/feed` and `/api/v1/categories` all answered 200. For scale: the Neon
database held 453 shows, so a fresh scrape does not come back thinner than what
was lost.

Twenty homepage requests against that database committed **2 transactions**
in `pg_stat_database`, where the uncached code made about ten queries per view.
That ratio is the whole reason the quota burned, and the reason it should not
burn again.

## Switching the app over

The schema expects two URLs, and the split is not optional: runtime queries go
through the pooler, migrations need a session-level advisory lock the pooler
cannot give them (`prisma/schema.prisma`, the `datasource` block).

| Variable | What it must point at |
| --- | --- |
| `DATABASE_URL` | the pooled/transaction-mode endpoint |
| `DATABASE_URL_UNPOOLED` | the direct endpoint (migrations, `pg_dump`) |

On Supabase those are ports `6543` and `5432` of the same host; Prisma wants
the pooled one marked as such:

```
postgresql://USER:PASSWORD@HOST:6543/postgres?pgbouncer=true&connection_limit=1
postgresql://USER:PASSWORD@HOST:5432/postgres
```

Three things are easy to miss:

1. **Both Vercel projects build this repository.** dondego.cl is served by one
   of them; the other has historically had no `DATABASE_URL_UNPOOLED`, and
   `package.json`'s build script *skips* `prisma migrate deploy` when it is
   unset. Set both variables in whichever project serves the domain, or the
   schema silently never migrates.
2. **The function region has to follow the database.** `vercel.json` pins
   `"regions": ["gru1"]` (São Paulo) because the Neon project sat in
   `sa-east-1`. If the new database is not in or near São Paulo, move this key
   with it — otherwise every query pays a cross-continent round trip again.
   The README's *Function region* section is the long version.
3. The datasource comment in `prisma/schema.prisma` names Neon when it explains
   why migrations need the direct URL. The reasoning holds for any pooler;
   reword it when the move lands so the next reader is not sent looking for a
   Neon project.

## Why this must not simply happen again

The quota did not burn through traffic alone. Every public page is
`force-dynamic`, and nothing cached: one homepage render made about ten
queries, asking for the upcoming shows twice over. A trickle of readers was
enough to keep the compute awake continuously.

`src/lib/data/cache.ts` now holds the listing queries in Next's data cache for
five minutes (paid tiles for one), shared across every visitor, deduplicated
within a render, and invalidated by the daily scrape through the `listings`
tag. Personalization still runs per reader — it reorders the cached list rather
than querying again.

Keep that property on the new provider. Whatever the plan allows, a public page
should not open a database connection per view.
