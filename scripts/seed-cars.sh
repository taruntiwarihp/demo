#!/usr/bin/env bash
# =============================================================================
# Seed the Phase 6 car catalogue (drafts, identity only) into the live DB.
#
#   scripts/seed-cars.sh [--dry]                 data/cars-india-ev.json
#   AFTER_MIGRATE='scripts/seed-cars.sh' scripts/release.sh   (as a release step)
#
# Runs src/pipeline/cars-seed.ts from the app image (IMAGE_TAG, default latest)
# like the night runner. Idempotent; never changes a published model.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
TAG=${IMAGE_TAG:-latest}
FILE=${CARS_SEED_FILE:-data/cars-india-ev.json}
ENVF=$(mktemp); trap 'rm -f "$ENVF"' EXIT
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.server.yml config --format json \
  | python3 -c '
import json, sys
e = json.load(sys.stdin)["services"]["app"]["environment"]
print("DATABASE_URL=" + e["DATABASE_URL"])' >"$ENVF"
docker run --rm --network wandergrid_default --env-file "$ENVF" --cpus 0.5 -m 512m -u "$(id -u):$(id -g)" \
  -v "$PWD/$(dirname "$FILE")":/seed:ro "wandergrid-app:$TAG" \
  sh -c 'mkdir -p /tmp/p && cp -r /app/src /tmp/p/ && ln -s /app/node_modules_full /tmp/p/node_modules && cd /tmp/p \
         && exec node --experimental-strip-types --no-warnings src/pipeline/cars-seed.ts "/seed/$1" ${2:-}' sh "$(basename "$FILE")" "${1:-}"
