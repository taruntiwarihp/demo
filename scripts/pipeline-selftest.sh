#!/usr/bin/env bash
# =============================================================================
# Content-pipeline tests that need Postgres and zod (tests/pipeline-db/).
# They run inside the app image — the host tests/ folder has neither — against
# a STAGING database, in one transaction that is always rolled back.
# No model is called. Run by scripts/candidate.sh after the migrations.
#
#   IMAGE_TAG=candidate STAGING_DB=facttrail_staging scripts/pipeline-selftest.sh
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
TAG=${IMAGE_TAG:-candidate}
DB=${STAGING_DB:-facttrail_staging}
[ "$DB" = "wandergrid" ] && { echo "refusing: the pipeline self-test never runs on the live database"; exit 1; }
ENVF=$(mktemp)
trap 'rm -f "$ENVF"' EXIT
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.server.yml config --format json \
  | python3 -c '
import json, sys
db = sys.argv[1]
e = json.load(sys.stdin)["services"]["app"]["environment"]
print("DATABASE_URL=" + e["DATABASE_URL"].rsplit("/", 1)[0] + "/" + db)' "$DB" >"$ENVF"
docker run --rm --network wandergrid_default --env-file "$ENVF" --cpus 0.5 -m 512m -u "$(id -u):$(id -g)" \
  -v "$PWD/tests/pipeline-db":/t:ro "wandergrid-app:$TAG" \
  sh -c 'mkdir -p /tmp/p/tests && cp -r /app/src /app/docs /tmp/p/ && cp -r /t /tmp/p/tests/pipeline-db \
         && ln -s /app/node_modules_full /tmp/p/node_modules && cd /tmp/p \
         && node --experimental-strip-types --no-warnings --test --test-reporter=spec tests/pipeline-db/*.test.ts'
