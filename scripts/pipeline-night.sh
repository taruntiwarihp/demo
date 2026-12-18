#!/usr/bin/env bash
# =============================================================================
# FactTrail night content pipeline (roadmap Phase 3, owner decisions §23).
#
#   scripts/pipeline-night.sh            one run with the default caps
#
# What it does, in order, and why:
#   1. Kill switch: PIPELINE_STOP file in the repo, or PIPELINE_DISABLED=1.
#   2. Never inside Indian market hours (03:45–10:00 UTC, Mon–Fri): EvenStocks
#      has priority on this VM and on the Claude plan.
#   3. Claude credentials on disk and the plan's allowance — read, never probed
#      with a model call (a cold `claude -p` costs ~30k tokens).
#   4. start-run → loop { runner step ; scripts/pipeline-call.sh } → finish-run.
#      The runner runs in the app image (0.5 CPU, 768 MB); the CLI runs here.
#
# Nothing it writes is published: drafts land in /admin/queue for an editor.
#
# Settings (env):
#   PIPELINE_DB=wandergrid           database (the live one; there is no staging copy)
#   PIPELINE_IMAGE=wandergrid-app:latest
#   PIPELINE_MAX_CALLS=12            model calls per run (each ~30k tokens of overhead + the work)
#   PIPELINE_MAX_ITEMS=4             entities started per run
#   PIPELINE_BATCH=2                 entities per model call (PIPELINE_BATCH_EXTRACT / _WRITE / _JUDGE per stage)
#   PIPELINE_USAGE_STOP=50 / PIPELINE_WEEK_STOP=70   plan % at which FactTrail stops
#   PIPELINE_ENTITIES=1,18           only these entities (testing)
#   PIPELINE_EXTRACT_RESEARCH_ONLY=1 also send Wikipedia/Wikivoyage-only entries to the
#                                    extract call (default: skip — such claims stay low)
#   PIPELINE_RESEARCH_FACTS=1        owner policy 2026-12-17: a verbatim-quoted research claim
#                                    may stand at medium (never high: no prices or hours), and
#                                    G6 accepts tier 4 as the best source (docs/PIPELINE.md)
#   PIPELINE_SCOPE=all               all | travel | cars (cars: Phase 6 EV specs only; testing)
#   PIPELINE_CARS=3,7                start these car models now (testing; still under the car caps)
#   PIPELINE_CARS_MAX_CALLS=3 / PIPELINE_CARS_MAX_ITEMS=3   cars' share of the run, used only
#                                    when travel has nothing left to send (travel first)
#   PIPELINE_DRY_RUN=1               every guard, the plan reading and start/finish of a run, but
#                                    the CLI is a stub that sends nothing (no model call is made)
#   PIPELINE_IGNORE_MARKET_HOURS=1   testing only
#
# Logs: logs/pipeline_YYYYMMDD.log (this script), logs/pipeline-cli.jsonl (every call).
# =============================================================================
set -uo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd)
cd "$REPO"
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:${PATH}"
export HOME="${HOME:-/home/Tarun}"

DB=${PIPELINE_DB:-wandergrid}
IMAGE=${PIPELINE_IMAGE:-wandergrid-app:latest}
MAX_CALLS=${PIPELINE_MAX_CALLS:-12}
MAX_ITEMS=${PIPELINE_MAX_ITEMS:-4}
WORK=${PIPELINE_WORK_DIR:-$REPO/logs/pipeline-work}
KILL_FILE=${PIPELINE_KILL_FILE:-$REPO/PIPELINE_STOP}
NET=wandergrid_default
mkdir -p "$REPO/logs" "$WORK"
LOG="$REPO/logs/pipeline_$(date -u +%Y%m%d).log"
log() { printf '[%s] %s\n' "$(date -u '+%F %T')" "$*" | tee -a "$LOG" >&2; }

# ── guards ──────────────────────────────────────────────────────────────────
if [ -f "$KILL_FILE" ] || [ "${PIPELINE_DISABLED:-0}" = "1" ]; then log "kill switch on; not running"; exit 0; fi

if [ "${PIPELINE_IGNORE_MARKET_HOURS:-0}" != "1" ]; then
  dow=$(date -u +%u); hm=$((10#$(date -u +%H%M)))
  if [ "$dow" -le 5 ] && [ "$hm" -ge 345 ] && [ "$hm" -lt 1000 ]; then log "Indian market hours; not running"; exit 0; fi
fi

exec 8>/tmp/facttrail-pipeline.lock
if ! flock -n 8; then log "another pipeline run holds the lock; not running"; exit 0; fi

python3 scripts/pipeline_host.py creds >>"$LOG" 2>&1 || { log "Claude credentials unusable; not running"; exit 1; }
"${CLAUDE_BIN:-/usr/bin/claude}" --version >/dev/null 2>&1 || { log "claude CLI missing"; exit 1; }
PIPELINE_WORK_DIR=$WORK python3 scripts/pipeline_host.py usage >>"$LOG" 2>&1 || { log "plan allowance too low (or unreadable); not running"; exit 0; }

# ── the app's environment, pointed at $DB ───────────────────────────────────
ENVF=$(mktemp)
trap 'rm -f "$ENVF" "$ENVF.calls"' EXIT
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.server.yml config --format json \
  | python3 -c '
import json, sys
db = sys.argv[1]
e = json.load(sys.stdin)["services"]["app"]["environment"]
e["DATABASE_URL"] = e["DATABASE_URL"].rsplit("/", 1)[0] + "/" + db
print("\n".join(f"{k}={v}" for k, v in e.items() if v is not None))' "$DB" >"$ENVF"

runner() {
  # Same pattern as migrate-live.sh: ESM ignores NODE_PATH, so run a copy
  # next to a node_modules link to the image's full production modules.
  docker run --rm --network "$NET" --env-file "$ENVF" --cpus 0.5 -m 768m -u "$(id -u):$(id -g)" \
    -e PIPELINE_WORK=/work -e PIPELINE_BATCH="${PIPELINE_BATCH:-2}" \
    -e PIPELINE_BATCH_EXTRACT="${PIPELINE_BATCH_EXTRACT:-}" -e PIPELINE_BATCH_WRITE="${PIPELINE_BATCH_WRITE:-}" \
    -e PIPELINE_BATCH_JUDGE="${PIPELINE_BATCH_JUDGE:-}" -e PIPELINE_RESEARCH_FACTS="${PIPELINE_RESEARCH_FACTS:-0}" \
    -e PIPELINE_INDIA_RATIO="${PIPELINE_INDIA_RATIO:-2}" \
    -e PIPELINE_SCOPE="${PIPELINE_SCOPE:-all}" -e PIPELINE_CARS_MAX_CALLS="${PIPELINE_CARS_MAX_CALLS:-3}" \
    -e PIPELINE_CARS_MAX_ITEMS="${PIPELINE_CARS_MAX_ITEMS:-3}" -e PIPELINE_BATCH_CARS="${PIPELINE_BATCH_CARS:-3}" \
    -e PIPELINE_CAR_FETCH_GAP_MS="${PIPELINE_CAR_FETCH_GAP_MS:-4000}" \
    -e PIPELINE_MODEL="${PIPELINE_MODEL:-sonnet}" -e PIPELINE_JUDGE_MODEL="${PIPELINE_JUDGE_MODEL:-}" \
    -e PIPELINE_EXTRACT_RESEARCH_ONLY="${PIPELINE_EXTRACT_RESEARCH_ONLY:-0}" \
    -v "$WORK":/work "$IMAGE" \
    sh -c 'mkdir -p /tmp/p && cp -r /app/src /app/docs /tmp/p/ && ln -s /app/node_modules_full /tmp/p/node_modules \
           && cd /tmp/p && exec node --experimental-strip-types --no-warnings src/pipeline/runner.ts "$@"' sh "$@"
}

# ── dry run: guards passed; show what a run would start, write nothing, call nothing ──
if [ "${PIPELINE_DRY_RUN:-0}" = "1" ]; then
  out=$(runner plan --max-items "$MAX_ITEMS" ${PIPELINE_CYCLE:+--cycle "$PIPELINE_CYCLE"}) || { log "dry run: plan failed: $out"; exit 1; }
  log "DRY RUN (no run row, no job, no model call). caps: $MAX_CALLS calls, $MAX_ITEMS items. would start: $out"
  exit 0
fi

# ── the run ─────────────────────────────────────────────────────────────────
START_ARGS=(start-run --max-calls "$MAX_CALLS" --max-items "$MAX_ITEMS")
[ -n "${PIPELINE_ENTITIES:-}" ] && START_ARGS+=(--entities "$PIPELINE_ENTITIES")
[ -n "${PIPELINE_CARS:-}" ] && START_ARGS+=(--cars "$PIPELINE_CARS")
[ -n "${PIPELINE_CYCLE:-}" ] && START_ARGS+=(--cycle "$PIPELINE_CYCLE")
out=$(runner "${START_ARGS[@]}") || { log "start-run failed: $out"; exit 1; }
RUN=$(echo "$out" | python3 -c 'import json,sys; print(json.load(sys.stdin)["run"])')
log "run $RUN started on $DB: $out"

status=done
used=0
for _ in $(seq 1 25); do
  step=$(runner step --run "$RUN" ${PIPELINE_CYCLE:+--cycle "$PIPELINE_CYCLE"}) || { log "step failed: $step"; status=failed; break; }
  log "step: $step"
  pending=$(ls "$WORK"/req/*.json 2>/dev/null | wc -l)
  if [ "$pending" -eq 0 ]; then
    if echo "$step" | grep -q '"capped":true'; then status=stopped_cap; fi
    break
  fi
  left=$((MAX_CALLS - used))
  scripts/pipeline-call.sh "$WORK" "$left" >"$ENVF.calls" 2>>"$LOG"; rc=$?
  n=$(tail -1 "$ENVF.calls")
  used=$((used + ${n:-0}))
  log "sent $n call(s) (run total $used of $MAX_CALLS), exit $rc"
  case $rc in
    0) ;;
    3) status=stopped_cap; break ;;
    4) status=stopped_kill; break ;;
    5) status=stopped_usage; break ;;
    *) status=failed; break ;;
  esac
done
# Store the last replies before closing; unsent requests go back in the queue.
[ "$status" != "failed" ] && { last=$(runner step --run "$RUN" ${PIPELINE_CYCLE:+--cycle "$PIPELINE_CYCLE"}) && log "final step: $last"; }
# A step after the cap may have written requests nobody will send this run.
runner finish-run --run "$RUN" --status "$status" --note "calls $used of $MAX_CALLS" | tee -a "$LOG"
find "$WORK/done" -type f -mtime +30 -delete 2>/dev/null || true
log "run $RUN finished: $status, $used call(s)"
