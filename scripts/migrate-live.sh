#!/usr/bin/env bash
# =============================================================================
# Apply pending migrations to the LIVE FactTrail database.
#   scripts/migrate-live.sh [image-tag]     (default: candidate)
#
# Order: run it on staging first (scripts/staging.sh migrate), then here, then
# switch the live app to the new image. It
#   1. dumps the live DB to /home/Tarun/backups/facttrail/pre-migrate-<ts>.dump
#   2. runs scripts/migrate.ts from the given image (it carries the migrations)
#      with a 5 s lock timeout, so it fails fast instead of queueing behind a
#      backup and blocking the site (EvenStocks lesson, 2026-12).
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
TAG=${1:-candidate}
C="-f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.server.yml"
OUT=/home/Tarun/backups/facttrail
mkdir -p "$OUT"
TS=$(date -u +%Y%m%d_%H%M%S)

docker exec wandergrid-postgres sh -c 'pg_dump -Fc -Z 9 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$OUT/pre-migrate-$TS.dump"
SIZE=$(stat -c %s "$OUT/pre-migrate-$TS.dump")
[ "$SIZE" -gt 10000 ] || { echo "backup too small ($SIZE bytes), stopping"; exit 1; }
echo "backup: $OUT/pre-migrate-$TS.dump ($SIZE bytes)"

ENVF=$(mktemp); trap 'rm -f "$ENVF"' EXIT
docker compose $C config --format json | python3 -c '
import json, sys
e = json.load(sys.stdin)["services"]["app"]["environment"]
print("\n".join(f"{k}={v}" for k, v in e.items() if v is not None))' >"$ENVF"

# ESM ignores NODE_PATH: run a copy of the script beside a node_modules link.
docker run --rm --network wandergrid_default --env-file "$ENVF" \
  -e PGOPTIONS='-c lock_timeout=5s' "wandergrid-app:$TAG" \
  sh -c 'mkdir -p /tmp/m && ln -s /app/node_modules_full /tmp/m/node_modules && cp /app/scripts/migrate.ts /tmp/m/ && cd /app && node --experimental-strip-types /tmp/m/migrate.ts'
