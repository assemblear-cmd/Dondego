#!/usr/bin/env bash
# Asks the public site for the pages a search engine asks for, and says which of
# them did not answer.
#
# In November 2026 the host switched the deployment off for thirty days and
# nobody was told: every address answered 402, Google dropped the pages it had
# indexed, and it was noticed in the traffic a month later. A page that answers
# is the one thing worth checking from outside, so that is all this does.
#
#   scripts/check-site.sh https://dondego.cl
#
# Prints one line per page and exits 1 if any of them failed twice in a row.
set -uo pipefail

site="${1:?usage: check-site.sh <origin>}"
site="${site%/}"
retry_after="${CHECK_RETRY_SECONDS:-45}"
headers="$(mktemp)"
trap 'rm -f "$headers"' EXIT

# "<status> <vercel error, if any>" for one address. Redirects are not followed:
# each of these pages is supposed to answer for itself.
probe() {
  local status reason
  status="$(curl --silent --output /dev/null --dump-header "$headers" --max-time 60 \
    --user-agent 'dondego-uptime-check' --write-out '%{http_code}' "$1")" || true
  # Only the characters the header is made of, since it ends up in an issue.
  reason="$(tr -d '\r' < "$headers" | sed -n 's/^x-vercel-error: *//Ip' | head -n 1 | tr -cd 'A-Z_')"
  echo "${status:-000}${reason:+ $reason}"
}

pages=(/ /hoy /fin-de-semana /conciertos /calendario /robots.txt /sitemaps/shows.xml)

# One event page too, whichever the sitemap names first: they are most of the
# site, and a different route from everything above.
event="$(curl --silent --max-time 60 "$site/sitemaps/shows.xml" |
  grep -o '<loc>[^<]*</loc>' | head -n 1 | sed -E 's#</?loc>##g; s#^https?://[^/]+##')"
case "$event" in /shows/*) pages+=("$event") ;; esac

failed=()
for page in "${pages[@]}"; do
  answer="$(probe "$site$page")"
  echo "$answer  $page"
  [ "$answer" = 200 ] || failed+=("$page")
done
[ "${#failed[@]}" -eq 0 ] && exit 0

# A deploy or a cold start is over in seconds. What still fails after a pause is
# worth waking someone for.
echo "Retrying ${#failed[@]} page(s) in ${retry_after}s"
sleep "$retry_after"
down=0
for page in "${failed[@]}"; do
  answer="$(probe "$site$page")"
  echo "$answer  $page"
  [ "$answer" = 200 ] || down=1
done
exit "$down"
