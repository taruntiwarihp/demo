#!/bin/bash
# =============================================================================
# FactTrail staging (2.0 roadmap §17). Every change runs here before it
# replaces the live app.
#
#   scripts/staging.sh refresh-db         copy the live DB into facttrail_staging
#   scripts/staging.sh refresh-cache      copy the live image cache into staging's own volume
#   scripts/staging.sh up [image-tag]     start staging app (default tag: candidate)
#   scripts/staging.sh migrate [image-tag] apply pending DB migrations to facttrail_staging
#   scripts/staging.sh down               stop it
#   scripts/staging.sh status
#
# Parallel work: set STAGING_DB / STAGING_NAME / STAGING_PORT / STAGING_CACHE_VOL
# to give each worktree its own copy (see scripts/candidate.sh).
#
# Staging = a separate database (facttrail_staging) inside the same Postgres
# container + one app container on 127.0.0.1:3310 (loopback only; reach it
# with an SSH tunnel). Small limits so it never competes with EvenStocks.
# The staging DB is a copy: writes there never touch the live site.
# =============================================================================
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd)   # works from a git worktree too
PG=wandergrid-postgres
DB=${STAGING_DB:-facttrail_staging}
NAME=${STAGING_NAME:-facttrail-staging}
PORT=${STAGING_PORT:-3310}
NET=wandergrid_default
CACHE_VOL=${STAGING_CACHE_VOL:-facttrail_staging_next_cache}
COMPOSE="docker compose -f $REPO/docker-compose.yml -f $REPO/docker-compose.prod.yml -f $REPO/docker-compose.server.yml"

# The live app's environment, pointed at the staging database.
write_env() {
  ENVF=$(mktemp)
  trap 'rm -f "$ENVF"' EXIT
  $COMPOSE config --format json | python3 -c '
import json, sys
db = sys.argv[1]
e = json.load(sys.stdin)["services"]["app"]["environment"]
e["DATABASE_URL"] = e["DATABASE_URL"].rsplit("/", 1)[0] + "/" + db
print("\n".join(f"{k}={v}" for k, v in e.items() if v is not None))' "$DB" >"$ENVF"
}

cmd=${1:-status}

case "$cmd" in
  refresh-db)
    docker exec "$PG" sh -c "dropdb -U \"\$POSTGRES_USER\" --if-exists $DB && createdb -U \"\$POSTGRES_USER\" $DB"
    docker exec "$PG" sh -c "pg_dump -Fc -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" | pg_restore -U \"\$POSTGRES_USER\" -d $DB --no-owner --exit-on-error"
    docker exec "$PG" sh -c "psql -U \"\$POSTGRES_USER\" -d $DB -tAc 'select count(*) from entities'" | sed 's/^/staging entities: /'
    ;;
  refresh-cache)
    # Without it every picture is encoded cold on 0.5 CPU and pages take minutes.
    docker volume create "$CACHE_VOL" >/dev/null
    docker run --rm -v wandergrid_next_cache:/from:ro -v "$CACHE_VOL":/to alpine \
      sh -c 'rm -rf /to/* && cp -a /from/. /to/ && chown -R 1001:1001 /to && du -sh /to'
    ;;
  up)
    TAG=${2:-candidate}
    docker volume inspect "$CACHE_VOL" >/dev/null 2>&1 || "$0" refresh-cache
    write_env
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    docker run -d --name "$NAME" --network "$NET" --env-file "$ENVF" \
      --cpus 0.5 -m 768m -p 127.0.0.1:$PORT:3000 -v "$CACHE_VOL":/app/.next/cache \
      --label facttrail.staging=1 "wandergrid-app:$TAG" >/dev/null
    for _ in $(seq 1 30); do
      curl -fsS -o /dev/null "http://127.0.0.1:$PORT/api/health" && break
      sleep 1
    done
    curl -s "http://127.0.0.1:$PORT/api/health"; echo
    echo "staging up: http://127.0.0.1:$PORT  (image wandergrid-app:$TAG, db $DB)"
    ;;
  migrate)
    # Same runner the image carries for the live DB (see CLAUDE.md). A 5 s lock
    # timeout makes a migration fail fast instead of queueing behind a backup.
    TAG=${2:-candidate}
    write_env
    # ESM ignores NODE_PATH, so run a copy of the script next to a node_modules
    # link to the image's full production modules (dotenv, drizzle-orm, pg).
    docker run --rm --network "$NET" --env-file "$ENVF" \
      -e PGOPTIONS='-c lock_timeout=5s' "wandergrid-app:$TAG" \
      sh -c 'mkdir -p /tmp/m && ln -s /app/node_modules_full /tmp/m/node_modules && cp /app/scripts/migrate.ts /tmp/m/ && cd /app && node --experimental-strip-types /tmp/m/migrate.ts'
    ;;
  down)
    docker rm -f "$NAME" >/dev/null 2>&1 && echo "staging stopped" || echo "staging not running"
    ;;
  status)
    docker ps --filter "name=$NAME" --format '{{.Names}} {{.Image}} {{.Status}}'
    ;;
  *)
    echo "usage: $0 refresh-db | refresh-cache | up [tag] | migrate [tag] | down | status"; exit 1 ;;
esac
