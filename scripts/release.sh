#!/usr/bin/env bash
# =============================================================================
# Release FactTrail: the ONE way a change reaches facttrailfacts.com.
#
#   scripts/release.sh            build, back up, migrate, switch, test, warm
#   AFTER_MIGRATE='<cmd>' scripts/release.sh   also run a one-off data step after the migration
#
# One environment (owner, 2026-12-17): there is no staging copy. Safety comes
# from the steps instead (errors anywhere after the switch roll back too):
#   1. unit tests on the host (a suite that fails to load fails the release)
#   2. build wandergrid-app:next (one build at a time, niced)
#   3. scripts/migrate-live.sh next: pg_dump, then pending migrations with a
#      5 s lock timeout. Migrations must stay additive, so the previous image
#      still runs on the migrated database and a rollback needs no DB restore.
#   4. switch: latest -> prev, next -> latest, recreate the app, wait for health
#   5. Playwright smoke against the live app (requests carry x-ft-smoke: 1, so
#      searches and error reports from the tests are not stored)
#   6. on any failure in 4-5: switch back to prev and stop
#   7. warm every image variant (scripts/prewarm-images.sh)
#
# Heavy work stays out of Indian market hours (EvenStocks shares the VM):
# weekdays 03:45-10:00 UTC it refuses unless FORCE=1.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
C="-f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.server.yml"
BASE=http://127.0.0.1:3300
mkdir -p logs
LOG="logs/release_$(date -u +%Y%m%d_%H%M%S).log"
say() { echo "[release $(date -u +%H:%M:%S)] $*" | tee -a "$LOG"; }

dow=$(date -u +%u); hm=$(date -u +%H%M)
if [ "${FORCE:-0}" != 1 ] && [ "$dow" -le 5 ] && [ "$hm" -ge 0345 ] && [ "$hm" -lt 1000 ]; then
  echo "Indian market hours (03:45-10:00 UTC, weekdays): run later or FORCE=1"; exit 1
fi

say "1/7 unit tests"
[ -d node_modules/zod ] || { say "no node_modules at the repo root (npm ci once)"; exit 1; }
if ! (cd tests && npx vitest run) >>"$LOG" 2>&1; then say "UNIT TESTS FAILED (see $LOG)"; exit 1; fi
grep -E "Test Files|Tests " "$LOG" | tail -2

say "2/7 build wandergrid-app:next"
ARGS=$(docker compose $C config --format json | python3 -c 'import json,sys,shlex;b=json.load(sys.stdin)["services"]["app"]["build"];print(" ".join("--build-arg "+shlex.quote(k+"="+v) for k,v in b["args"].items()))')
exec 9>/tmp/facttrail-build.lock
flock 9
if ! eval nice -n 15 docker buildx build --load --network host --allow network.host -t wandergrid-app:next $ARGS . >>"$LOG" 2>&1; then
  say "BUILD FAILED"; grep -nE "Error|error TS|Type error" "$LOG" | head -20 || true; exit 1
fi
flock -u 9

say "3/7 back up + migrate the live database"
./scripts/migrate-live.sh next 2>&1 | tee -a "$LOG"
# One-off data step a release needs before its tests (runs with the new image):
#   AFTER_MIGRATE='scripts/import-geo.sh --db wandergrid' scripts/release.sh
if [ -n "${AFTER_MIGRATE:-}" ]; then
  say "3b/7 $AFTER_MIGRATE"
  IMAGE_TAG=next bash -c "$AFTER_MIGRATE" 2>&1 | tee -a "$LOG"
fi

say "3c/7 pipeline DB self-test (throwaway copy of the migrated DB, dropped after)"
if ! IMAGE_TAG=next ./scripts/pipeline-selftest.sh >>"$LOG" 2>&1; then
  grep -E "✖|fail" "$LOG" | tail -10 || true; say "PIPELINE SELF-TEST FAILED (live app unchanged)"; exit 1
fi
grep -E "^ℹ (pass|fail)" "$LOG" | tail -2

rollback() {
  DONE=1  # the EXIT trap must not run it a second time
  say "ROLLING BACK to wandergrid-app:prev"
  docker tag wandergrid-app:prev wandergrid-app:latest
  docker compose $C up -d --no-build --force-recreate app >>"$LOG" 2>&1
  for _ in $(seq 1 40); do curl -sf -o /dev/null "$BASE/api/health" && break; sleep 3; done
  say "rolled back; live runs the previous image"
  exit 1
}

say "4/7 switch the live app"
SWITCHED=1
trap '[ "${SWITCHED:-0}" = 1 ] && [ "${DONE:-0}" != 1 ] && rollback' EXIT
docker tag wandergrid-app:latest wandergrid-app:prev
docker tag wandergrid-app:next wandergrid-app:latest
docker compose $C up -d --no-build --force-recreate app >>"$LOG" 2>&1
ok=0; for _ in $(seq 1 40); do curl -sf -o /dev/null "$BASE/api/health" && { ok=1; break; }; sleep 3; done
[ $ok = 1 ] || { say "app did not become healthy"; rollback; }

say "5/7 smoke tests against the live app"
if ! (cd tests && BASE_URL="$BASE" npx playwright test) >>"$LOG" 2>&1; then
  # "|| true": under pipefail, head closing the pipe (SIGPIPE, exit 141) would
  # otherwise end the script before rollback runs — it did on 2026-12-17.
  grep -E "✘|Error:|expect\(" "$LOG" | head -20 || true
  rollback
fi
grep -E "passed|skipped|failed" "$LOG" | tail -3

DONE=1
say "6/7 clean up"
docker rmi wandergrid-app:next >/dev/null 2>&1 || true

say "7/7 warm images"
./scripts/prewarm-images.sh "$BASE" 2>&1 | tail -3 | tee -a "$LOG"
say "released $(git rev-parse --short HEAD); rollback image: wandergrid-app:prev"
