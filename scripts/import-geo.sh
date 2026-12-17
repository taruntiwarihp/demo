#!/bin/bash
# =============================================================================
# World gazetteer import (2.0 roadmap Phase 2). See scripts/import-geo.ts.
#
#   scripts/import-geo.sh --db facttrail_staging [--dry-run]
#   scripts/import-geo.sh --db facttrail_staging --refresh   re-download the files first
#
# --db is required and names the database inside wandergrid-postgres: there is
# no default, so a test run can never land on the live database by accident.
# The live database is written only with the owner's go-ahead, after a staging
# run, a --dry-run against it and a pg_dump (roadmap §19).
#
# Files (≈ 30 MB, kept in $GEO_DIR, default ~/.cache/facttrail/geonames):
#   GeoNames countryInfo.txt, admin1CodesASCII.txt, cities15000.zip (CC BY 4.0)
#   OurAirports airports.csv (public domain)
#
# Runs the TypeScript inside the app image (its node_modules_full has pg),
# niced, on the compose network. IMAGE defaults to wandergrid-app:latest.
# =============================================================================
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd)
GEO_DIR=${GEO_DIR:-$HOME/.cache/facttrail/geonames}
IMAGE=${IMAGE:-wandergrid-app:${IMAGE_TAG:-latest}}
NET=wandergrid_default
COMPOSE="docker compose -f $REPO/docker-compose.yml -f $REPO/docker-compose.prod.yml -f $REPO/docker-compose.server.yml"

DB=""; PASS=(); REFRESH=0
while [ $# -gt 0 ]; do
  case "$1" in
    --db) DB=$2; shift 2 ;;
    --refresh) REFRESH=1; shift ;;
    *) PASS+=("$1"); shift ;;
  esac
done
[ -n "$DB" ] || { echo "usage: $0 --db <database> [--dry-run] [--refresh]"; exit 1; }

mkdir -p "$GEO_DIR"
fetch() { # url file
  if [ "$REFRESH" = 1 ] || [ ! -s "$GEO_DIR/$2" ]; then
    echo "downloading $2"
    curl -sSfL --retry 3 -o "$GEO_DIR/$2.part" "$1" && mv "$GEO_DIR/$2.part" "$GEO_DIR/$2"
  fi
}
G=https://download.geonames.org/export/dump
fetch $G/countryInfo.txt countryInfo.txt
fetch $G/admin1CodesASCII.txt admin1CodesASCII.txt
fetch $G/cities15000.zip cities15000.zip
fetch https://davidmegginson.github.io/ourairports-data/airports.csv airports.csv
if [ "$REFRESH" = 1 ] || [ ! -s "$GEO_DIR/cities15000.txt" ]; then
  python3 -I -c 'import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extract("cities15000.txt", sys.argv[2])' \
    "$GEO_DIR/cities15000.zip" "$GEO_DIR"
fi

ENVF=$(mktemp); trap 'rm -f "$ENVF"' EXIT
$COMPOSE config --format json | python3 -c '
import json, sys
e = json.load(sys.stdin)["services"]["app"]["environment"]
print("DATABASE_URL=" + e["DATABASE_URL"].rsplit("/", 1)[0] + "/" + sys.argv[1])' "$DB" >"$ENVF"

# The script imports src/lib/format.ts and src/lib/routes.ts, so copy those
# next to it in the same layout, with a link to the image's full modules.
nice -n 15 docker run --rm --network "$NET" --env-file "$ENVF" \
  -v "$GEO_DIR":/geo:ro -v "$REPO/scripts/import-geo.ts":/src/scripts/import-geo.ts:ro \
  -v "$REPO/src/lib/format.ts":/src/src/lib/format.ts:ro -v "$REPO/src/lib/routes.ts":/src/src/lib/routes.ts:ro \
  "$IMAGE" sh -c 'mkdir -p /tmp/g && cp -r /src/. /tmp/g/ && ln -s /app/node_modules_full /tmp/g/node_modules &&
    echo "{\"type\":\"module\"}" > /tmp/g/package.json &&
    node --experimental-strip-types --disable-warning=ExperimentalWarning /tmp/g/scripts/import-geo.ts --dir /geo --db "$0" "$@"' \
  "$DB" "${PASS[@]}"
