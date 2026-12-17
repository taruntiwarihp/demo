#!/usr/bin/env bash
# Build the app image as wandergrid-app:candidate, start it on staging, run the tests.
# Stops at the first failure, so a failed build never tests an older image.
set -euo pipefail
cd "$(dirname "$0")/.."
# Parallel worktrees: IMAGE_TAG (default candidate) and the STAGING_* variables
# of staging.sh give each its own image, container, port and database.
TAG=${IMAGE_TAG:-candidate}
PORT=${STAGING_PORT:-3310}
DBN=${STAGING_DB:-facttrail_staging}
C="-f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.server.yml"
LOG="logs/build_$(date +%Y%m%d_%H%M%S).log"
mkdir -p logs
ARGS=$(docker compose $C config --format json | python3 -c 'import json,sys,shlex;b=json.load(sys.stdin)["services"]["app"]["build"];print(" ".join("--build-arg "+shlex.quote(k+"="+v) for k,v in b["args"].items()))')
echo "building wandergrid-app:$TAG (log: $LOG); waiting for the build lock if another build runs"
# One FactTrail build at a time: the VM is shared with EvenStocks.
exec 9>/tmp/facttrail-build.lock
flock 9
if ! eval nice -n 15 docker buildx build --load --network host --allow network.host -t "wandergrid-app:$TAG" $ARGS . >"$LOG" 2>&1; then
  echo "BUILD FAILED"; grep -nE "Error|error TS|Type error" "$LOG" | head -20; exit 1
fi
flock -u 9
./scripts/staging.sh up "$TAG" >/dev/null
for _ in $(seq 1 40); do curl -sf -o /dev/null "http://127.0.0.1:$PORT/api/health" && break; sleep 3; done
./scripts/staging.sh migrate "$TAG"
# Smoke-test reports from earlier runs would trip the 5-an-hour limit.
docker exec wandergrid-postgres sh -c "psql -U \"\$POSTGRES_USER\" -d $DBN -qtAc \"DELETE FROM error_reports WHERE message LIKE '[smoke-test]%'\"" || true
# Unit tests. src/pipeline imports zod, resolved from the repo-root node_modules
# (npm ci at the root once per tree). A suite that fails to load must fail the run:
# grepping only the "Tests" line once hid a whole unloaded suite.
[ -d node_modules/zod ] || { echo "UNIT TESTS: no node_modules/zod at the repo root (run npm ci)"; exit 1; }
(cd tests && npx vitest run >/tmp/facttrail-vitest-$TAG.log 2>&1); V=$?
grep -E "Test Files|Tests " /tmp/facttrail-vitest-$TAG.log
[ $V -eq 0 ] || { echo "UNIT TESTS FAILED (log: /tmp/facttrail-vitest-$TAG.log)"; exit 1; }
# Content pipeline: DB idempotency + reply schemas, in the image, rolled back.
IMAGE_TAG=$TAG STAGING_DB=$DBN ./scripts/pipeline-selftest.sh 2>&1 | grep -E "^ℹ (tests|pass|fail)|✖"
cd tests && BASE_URL="http://127.0.0.1:$PORT" npx playwright test "$@"
