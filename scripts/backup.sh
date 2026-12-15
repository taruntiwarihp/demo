#!/bin/bash
# =============================================================================
# FactTrail nightly backup (2.0 roadmap §17, Phase 0).
#
# Cron: 20:30 UTC (02:00 IST) — clear of the EvenStocks backup at 18:30 UTC.
#
#   Database  pg_dump -Fc of the wandergrid DB  → gdrive:facttrail-backups/db/<date>/
#   Weekly    (Sunday) the same dump            → gdrive:facttrail-backups/weekly/<date>/
#   Media     (Sunday) public/media/ synced     → gdrive:facttrail-backups/media/
#
# Retention: Drive db/ 14 days, weekly/ ~8 weeks, local last 3 dumps.
# A skipped or failed upload is a FAILURE: it exits non-zero and alerts the
# admin through EvenStocks' fail-closed notifier (admin only, never a user).
#
# Restore: scripts/restore-drill.sh proves a dump restores (run monthly).
# =============================================================================
set -uo pipefail

REPO=/home/Tarun/dev/wandergrid
LOCAL=/home/Tarun/backups/facttrail
REMOTE=gdrive:facttrail-backups
DAY=$(date -u +%Y-%m-%d)
LOG_DIR=$REPO/logs
LOG=$LOG_DIR/backup_$(date -u +%Y%m%d).log
NOTIFY=/home/Tarun/prod/evenstocks/scripts/_notify_whatsapp.sh
CONTAINER=wandergrid-postgres

mkdir -p "$LOCAL" "$LOG_DIR"
exec >>"$LOG" 2>&1
echo "=== $(date -u +%FT%TZ) FactTrail backup start"

fail() {
  echo "FAIL: $1"
  [ -x "$NOTIFY" ] && "$NOTIFY" "FactTrail backup FAILED ($DAY): $1. Log: $LOG" || true
  exit 1
}

DUMP=$LOCAL/facttrail_${DAY}.dump

# 1. Dump. Low priority so EvenStocks never waits on it.
nice -n 15 ionice -c3 docker exec "$CONTAINER" sh -c \
  'pg_dump -Fc -Z 9 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >"$DUMP.part" \
  || fail "pg_dump exited non-zero"
mv "$DUMP.part" "$DUMP"

# 2. Prove the file is a readable archive with real tables in it.
SIZE=$(stat -c %s "$DUMP")
[ "$SIZE" -gt 10000 ] || fail "dump is only $SIZE bytes"
TABLES=$(docker exec -i "$CONTAINER" pg_restore --list <"$DUMP" | grep -c 'TABLE DATA') \
  || fail "pg_restore --list could not read the dump"
[ "$TABLES" -ge 15 ] || fail "dump lists only $TABLES tables"
echo "dump ok: $SIZE bytes, $TABLES tables"

# 3. Upload and confirm the remote copy has the same size.
rclone copy "$DUMP" "$REMOTE/db/$DAY/" || fail "rclone upload of the dump failed"
RSIZE=$(rclone size --json "$REMOTE/db/$DAY/" | python3 -c 'import json,sys;print(json.load(sys.stdin)["bytes"])')
[ "$RSIZE" = "$SIZE" ] || fail "remote size $RSIZE != local size $SIZE"
echo "uploaded: $REMOTE/db/$DAY/ ($RSIZE bytes)"

# 4. Sunday: a weekly copy and the media folder.
if [ "$(date -u +%u)" = "7" ]; then
  rclone copy "$DUMP" "$REMOTE/weekly/$DAY/" || fail "weekly copy failed"
  nice -n 15 rclone sync "$REPO/public/media" "$REMOTE/media" || fail "media sync failed"
  echo "weekly copy + media sync done"
fi

# 5. Retention (only after a verified upload).
rclone delete "$REMOTE/db" --min-age 15d && rclone rmdirs "$REMOTE/db" --leave-root
rclone delete "$REMOTE/weekly" --min-age 60d 2>/dev/null && rclone rmdirs "$REMOTE/weekly" --leave-root 2>/dev/null
ls -1t "$LOCAL"/facttrail_*.dump | tail -n +4 | xargs -r rm -f
find "$LOG_DIR" -name 'backup_*.log' -mtime +30 -delete

echo "=== $(date -u +%FT%TZ) FactTrail backup OK"
