#!/bin/bash
# =============================================================================
# FactTrail restore drill (2.0 roadmap §17). Run monthly; also after any
# change to backup.sh.
#
# Takes the newest dump on Drive (or a path given as $1), restores it into a
# throwaway database `facttrail_restore_check` inside the same Postgres
# container, compares row counts of the key tables with the live database,
# then drops the throwaway database. The live database is only ever READ.
#
# Exit 0 = the backup restores and matches; non-zero = it does not.
# =============================================================================
set -euo pipefail

CONTAINER=wandergrid-postgres
REMOTE=gdrive:facttrail-backups/db
CHECK_DB=facttrail_restore_check
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"; docker exec "$CONTAINER" sh -c "dropdb -U \"\$POSTGRES_USER\" --if-exists $CHECK_DB" >/dev/null 2>&1 || true' EXIT

if [ "${1:-}" ]; then
  DUMP=$1
else
  LATEST=$(rclone lsf "$REMOTE" --dirs-only | sort | tail -1)
  [ -n "$LATEST" ] || { echo "no backups on Drive"; exit 1; }
  rclone copy "$REMOTE/$LATEST" "$WORK/"
  DUMP=$(ls "$WORK"/*.dump | head -1)
  echo "restoring $REMOTE/$LATEST"
fi

docker exec "$CONTAINER" sh -c "dropdb -U \"\$POSTGRES_USER\" --if-exists $CHECK_DB && createdb -U \"\$POSTGRES_USER\" $CHECK_DB"
docker exec -i "$CONTAINER" sh -c "pg_restore -U \"\$POSTGRES_USER\" -d $CHECK_DB --no-owner --exit-on-error" <"$DUMP"

TABLES="countries states cities entities facts sources fact_sources images entity_images faqs content_blocks users"
SQL=""
for t in $TABLES; do SQL="$SQL select '$t', count(*) from $t union all"; done
SQL="${SQL% union all};"

LIVE=$(docker exec "$CONTAINER" sh -c "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -tA -F' ' -c \"$SQL\"")
REST=$(docker exec "$CONTAINER" sh -c "psql -U \"\$POSTGRES_USER\" -d $CHECK_DB -tA -F' ' -c \"$SQL\"")

echo "table live restored"
paste -d' ' <(echo "$LIVE") <(echo "$REST" | cut -d' ' -f2)
if [ "$LIVE" = "$REST" ]; then
  echo "RESTORE DRILL PASSED"
else
  echo "RESTORE DRILL: counts differ (expected only if content changed since the dump)"
  exit 2
fi
