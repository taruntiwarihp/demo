#!/bin/bash
# =============================================================================
# FactTrail uptime + disk check (2.0 roadmap §17). Cron: every 5 minutes.
#
# Checks the public site through Cloudflare (what visitors see) and the app
# directly on 127.0.0.1:3300 (to tell an app failure from an edge failure),
# plus root-disk usage. Plain curl only — never an AI call on a timer.
#
# Alerts go to the admin through EvenStocks' fail-closed notifier, and only on
# a CHANGE of state (down -> alert once, back up -> "recovered" once), so a
# long outage does not send one message every five minutes.
# =============================================================================
set -uo pipefail

STATE_DIR=${FT_STATE_DIR:-/home/Tarun/dev/wandergrid/logs}
STATE=$STATE_DIR/health.state
LOG=$STATE_DIR/health.log
NOTIFY=${FT_NOTIFY:-/home/Tarun/prod/evenstocks/scripts/_notify_whatsapp.sh}
SITE=${FT_SITE:-https://facttrailfacts.com}
mkdir -p "$STATE_DIR"

problems=()

check() { # name url
  local code
  code=$(curl -s -o /dev/null -m 20 -w '%{http_code}' "$2") || code=000
  [ "$code" = "200" ] || problems+=("$1 HTTP $code")
}

check "site /" "$SITE/"
check "site health" "$SITE/api/health"
check "app direct" "http://127.0.0.1:3300/api/health"

DISK=$(df --output=pcent / | tail -1 | tr -dc 0-9)
[ "$DISK" -lt 85 ] || problems+=("root disk ${DISK}% used")

for c in wandergrid-app wandergrid-postgres wandergrid-redis; do
  s=$(docker inspect -f '{{.State.Health.Status}}' "$c" 2>/dev/null || echo missing)
  [ "$s" = "healthy" ] || problems+=("$c $s")
done

NOW=$(date -u +%FT%TZ)
PREV=$(cat "$STATE" 2>/dev/null || echo ok)

if [ ${#problems[@]} -eq 0 ]; then
  if [ "$PREV" != "ok" ]; then
    echo "$NOW RECOVERED" >>"$LOG"
    [ -x "$NOTIFY" ] && "$NOTIFY" "FactTrail recovered at $NOW (was: $PREV)" >/dev/null 2>&1
  fi
  echo ok >"$STATE"
else
  MSG=$(IFS='; '; echo "${problems[*]}")
  echo "$NOW PROBLEM $MSG" >>"$LOG"
  if [ "$PREV" = "ok" ]; then
    [ -x "$NOTIFY" ] && "$NOTIFY" "FactTrail problem at $NOW: $MSG" >/dev/null 2>&1
  fi
  echo "$MSG" >"$STATE"
fi
# Keep the log small.
tail -n 2000 "$LOG" >"$LOG.tmp" 2>/dev/null && mv "$LOG.tmp" "$LOG"
