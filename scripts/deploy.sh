#!/usr/bin/env bash
#
# Deploy to the server. Run from the project root ON the server.
#
#   ./scripts/deploy.sh
#
# What it does, in order: pull, build the image, run migrations, bring the app
# up, then verify four real URLs. It refuses to leave a broken deployment
# running silently — if the smoke test fails it says so and exits non-zero.

set -euo pipefail

COMPOSE="docker compose -f docker-compose.yml -f docker-compose.prod.yml"
SITE_URL="${NEXT_PUBLIC_SITE_URL:-http://127.0.0.1:3000}"

log()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
fail() { printf '\n\033[1;31mFAILED: %s\033[0m\n' "$*" >&2; exit 1; }

# ── preflight ───────────────────────────────────────────────────────────────
[ -f .env ] || fail ".env is missing. Copy .env.example and fill it in."

# A default secret in production would let anyone forge a CMS session.
if grep -q "change-me-to-a-long-random-string" .env; then
  fail "SESSION_SECRET is still the placeholder. Generate one: openssl rand -base64 48"
fi

log "Pulling latest"
git pull --ff-only

log "Building"
# Build first, separately: a build failure should not take the running site
# down, and with this order it does not.
$COMPOSE build app

log "Starting database"
$COMPOSE up -d postgres redis
# Wait for the healthcheck rather than sleeping a guessed number of seconds.
for i in $(seq 1 30); do
  if $COMPOSE exec -T postgres pg_isready -q; then break; fi
  [ "$i" = 30 ] && fail "Postgres did not become ready"
  sleep 2
done

log "Applying migrations"
# Migrations run inside the app image, which carries them, so the host needs
# no Node toolchain at all.
$COMPOSE run --rm --no-deps \
  -e NODE_PATH=/app/node_modules_full \
  app node -e "
    const { execSync } = require('child_process');
    execSync('node --experimental-strip-types scripts/migrate.ts', { stdio: 'inherit' });
  " || fail "Migrations failed — the previous version is still serving"

log "Starting app and edge"
$COMPOSE up -d app nginx

# ── smoke test ──────────────────────────────────────────────────────────────
log "Verifying"
sleep 5

check() {
  local path="$1" expect="${2:-200}"
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' -L "${SITE_URL}${path}" || echo 000)
  if [ "$code" != "$expect" ]; then
    printf '  \033[1;31m✗ %-46s %s (expected %s)\033[0m\n' "$path" "$code" "$expect"
    return 1
  fi
  printf '  \033[1;32m✓ %-46s %s\033[0m\n' "$path" "$code"
}

ok=0
check "/api/health"                                   || ok=1
check "/"                                             || ok=1
check "/india"                                        || ok=1
check "/india/rajasthan/jaipur"                       || ok=1
check "/india/rajasthan/jaipur/places/amer-fort"      || ok=1
check "/sitemap.xml"                                  || ok=1

[ "$ok" = 0 ] || fail "Smoke test failed. Check: $COMPOSE logs --tail=100 app"

log "Deployed"
$COMPOSE ps
