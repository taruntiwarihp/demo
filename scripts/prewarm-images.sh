#!/usr/bin/env bash
#
# Encode every image variant the site links to, so no visitor pays for it.
#
#   ./scripts/prewarm-images.sh [base_url]     (default http://127.0.0.1:3300)
#
# Walks sitemap.xml, collects every /_next/image URL from each page's srcsets,
# and requests each once with a WebP Accept header. The optimiser caches the
# result in .next/cache/images (a volume on the server), so after this runs a
# first page view is served from disk. Idempotent; a warm run takes seconds.

set -euo pipefail
BASE="${1:-http://127.0.0.1:3300}"
PAR="${PAR:-4}"

pages=$(curl -fsS "$BASE/sitemap.xml" | grep -o '<loc>[^<]*' | sed 's|<loc>||; s|^https\?://[^/]*||')
urls=$(for p in $pages; do
  curl -fsS "$BASE$p" | grep -o '/_next/image?url=[^" ,\\]*' | sed 's/&amp;/\&/g' | grep '&w=[0-9]*&q='
done | sort -u)

n=$(printf '%s\n' "$urls" | grep -c . || true)
echo "[prewarm] $(printf '%s\n' "$pages" | grep -c .) pages, $n image variants"
start=$(date +%s)
printf '%s\n' "$urls" | xargs -P "$PAR" -I{} curl -s -o /dev/null -H 'Accept: image/webp' -w '%{http_code}\n' "$BASE{}" \
  | sort | uniq -c | sed 's/^/[prewarm] /'
echo "[prewarm] done in $(( $(date +%s) - start ))s"
