#!/usr/bin/env bash
# =============================================================================
# Send pending content-pipeline requests to the Claude CLI, one at a time.
#
#   scripts/pipeline-call.sh WORK_DIR MAX_CALLS
#
# Reads WORK_DIR/req/*.json (written by src/pipeline/runner.ts), runs one
# `claude -p --model <sonnet>` per file with tools, MCP servers and session
# files off, and writes WORK_DIR/res/<id>.json for the runner. Every call is
# appended to logs/pipeline-cli.jsonl (time, purpose, item ids, duration,
# exit status, output size, tokens).
#
# Before EVERY call: kill switch, call cap, plan allowance (no model call).
# Exit: 0 all sent · 3 call cap · 4 kill switch · 5 plan allowance / limit.
# Prints the number of calls made as the last line.
#
# CLAUDE_BIN may point at a stub (tests do this); nothing here assumes the
# real CLI beyond its --output-format json reply.
# =============================================================================
set -uo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd)
WORK=${1:?usage: pipeline-call.sh WORK_DIR MAX_CALLS}
MAX=${2:?usage: pipeline-call.sh WORK_DIR MAX_CALLS}
CLAUDE_BIN=${CLAUDE_BIN:-/usr/bin/claude}
LOG=${PIPELINE_CLI_LOG:-$REPO/logs/pipeline-cli.jsonl}
KILL_FILE=${PIPELINE_KILL_FILE:-$REPO/PIPELINE_STOP}
TIMEOUT=${PIPELINE_CALL_TIMEOUT:-600}
HOST_PY="python3 $REPO/scripts/pipeline_host.py"
export PIPELINE_WORK_DIR=$WORK

mkdir -p "$WORK/res" "$(dirname "$LOG")"
SCRATCH=$(mktemp -d)
trap 'rm -rf "$SCRATCH"' EXIT
calls=0
done_with() { echo "$calls"; exit "$1"; }

for req in $(ls "$WORK"/req/*.json 2>/dev/null | sort); do
  id=$(basename "$req" .json)
  [ -f "$WORK/res/$id.json" ] && continue
  if [ -f "$KILL_FILE" ] || [ "${PIPELINE_DISABLED:-0}" = "1" ]; then
    echo "kill switch on: stopping before $id" >&2; done_with 4
  fi
  if [ "$calls" -ge "$MAX" ]; then
    echo "call cap $MAX reached: $id left for the next run" >&2; done_with 3
  fi
  if ! $HOST_PY usage >&2; then done_with 5; fi

  rm -rf "$SCRATCH/call" && mkdir -p "$SCRATCH/call/cwd"
  model=$($HOST_PY prepare "$req" "$SCRATCH/call") || { echo "bad request file $req" >&2; continue; }
  start=$(date +%s%3N)
  # An empty working directory: no project CLAUDE.md, no auto-memory, nothing to read.
  ( cd "$SCRATCH/call/cwd" && timeout "$TIMEOUT" nice -n 10 "$CLAUDE_BIN" -p \
      --model "$model" --output-format json --tools "" --strict-mcp-config \
      --no-session-persistence --system-prompt "$(cat "$SCRATCH/call/system.txt")" \
      < "$SCRATCH/call/input.txt" > "$SCRATCH/call/out.json" 2> "$SCRATCH/call/err.txt" )
  rc=$?
  dur=$(( $(date +%s%3N) - start ))
  calls=$((calls + 1))
  flag=$($HOST_PY finish "$req" "$SCRATCH/call/out.json" "$SCRATCH/call/err.txt" "$rc" "$start" "$dur" \
           "$WORK/res/$id.json" "$LOG")
  echo "call $calls: $id exit $rc in ${dur} ms" >&2
  if [ "$flag" = "limit" ]; then echo "the CLI reported a plan limit: stopping" >&2; done_with 5; fi
done
done_with 0
