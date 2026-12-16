#!/usr/bin/env bash
# Build the app image as wandergrid-app:candidate, start it on staging, run the tests.
# Stops at the first failure, so a failed build never tests an older image.
set -euo pipefail
cd "$(dirname "$0")/.."
C="-f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.server.yml"
LOG="logs/build_$(date +%Y%m%d_%H%M%S).log"
mkdir -p logs
ARGS=$(docker compose $C config --format json | python3 -c 'import json,sys,shlex;b=json.load(sys.stdin)["services"]["app"]["build"];print(" ".join("--build-arg "+shlex.quote(k+"="+v) for k,v in b["args"].items()))')
echo "building (log: $LOG)"
if ! eval nice -n 15 docker buildx build --load --network host --allow network.host -t wandergrid-app:candidate $ARGS . >"$LOG" 2>&1; then
  echo "BUILD FAILED"; grep -nE "Error|error TS|Type error" "$LOG" | head -20; exit 1
fi
./scripts/staging.sh up candidate >/dev/null
for _ in $(seq 1 40); do curl -sf -o /dev/null http://127.0.0.1:3310/api/health && break; sleep 3; done
./scripts/staging.sh migrate candidate
# Smoke-test reports from earlier runs would trip the 5-an-hour limit.
docker exec wandergrid-postgres sh -c "psql -U \"\$POSTGRES_USER\" -d facttrail_staging -qtAc \"DELETE FROM error_reports WHERE message LIKE '[smoke-test]%'\"" || true
(cd tests && npx vitest run 2>&1 | grep -E "Tests ")
cd tests && npx playwright test "$@"
