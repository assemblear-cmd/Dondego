#!/bin/sh
# The production build, whichever host is building us.
#
# Vercel and Render both arrive here through `npm run build`. Everything except
# one step is the same on both; `prisma migrate deploy` is the exception,
# because it writes to the production database. It must run for a real
# production deploy and must never run for a preview build, which is built from
# the same repository but has no business touching prod.
set -e

run_migrations=no
if [ "$VERCEL_ENV" = "production" ]; then
  run_migrations=yes
elif [ "$RENDER" = "true" ] && [ "$IS_PULL_REQUEST" != "true" ]; then
  # Render sets RENDER on every build, including preview services, which it
  # marks with IS_PULL_REQUEST.
  run_migrations=yes
fi

if [ "$run_migrations" = yes ]; then
  if [ -n "$DATABASE_URL_UNPOOLED" ]; then
    # Migrations need session-level advisory locks, which a transaction-mode
    # pooler cannot hold -- that is what the direct connection is for.
    prisma migrate deploy
  else
    echo "SKIPPED prisma migrate deploy: DATABASE_URL_UNPOOLED is unset in this environment"
  fi
fi

prisma generate

# Next 15.5 does not cache a page reached through the middleware's rewrite, which
# is every public address of the on-demand listing pages. The script makes the
# one-line fix Next 16 made, and fails the build if it cannot.
node scripts/patch-next.mjs

next build
