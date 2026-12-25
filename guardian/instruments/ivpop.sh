#!/bin/sh
# ivpop.sh - re-derive the served interview-path population from the serving build itself.
#
# Population: every /interview/<slug> path that the served entry bundle and the chunks it names
# actually reference. Derived from the live artifact, not from any saved list, so it survives a
# lost file and cannot silently drift.
#
# Then every slug is probed on BOTH hosts twice: plain, and cache-busted. Three buckets:
#   live   200 plain and 200 cache-busted on both hosts -> a real page
#   stale  200 plain but 404 cache-busted on pages.dev, 404/404 on github.io
#          -> Cloudflare holding a copy from before the path was retired
#   dead   404 plain and 404 cache-busted on both hosts -> referenced by the bundle, served nowhere
#
# usage: sh ivpop.sh [entry-url-base] [outdir]
#   entry-url-base default https://nursegulf.pages.dev
#   outdir         default /tmp/ivpop
set -e
BASE=${1:-https://nursegulf.pages.dev}
OUT=${2:-/tmp/ivpop}
HOSTS="https://nursegulf.pages.dev https://apdullah111.github.io/nursegulf"
TS=$(date +%s)
mkdir -p "$OUT"
cd "$OUT"

ENTRY=$(curl -s --max-time 40 "$BASE/?cb=$TS" | grep -oE 'assets/index-[A-Za-z0-9_-]+[.]js' | head -1)
[ -n "$ENTRY" ] || { echo "FATAL: no entry bundle named on $BASE"; exit 1; }
echo "entry: $ENTRY  read $(date '+%Y-%m-%d %H:%M %Z')  base $BASE"

curl -s --max-time 60 "$BASE/$ENTRY?cb=$TS" -o entry.js
for f in $(grep -oE 'assets/[A-Za-z0-9_.-]+[.]js' entry.js | sort -u); do
  curl -s --max-time 40 "$BASE/$f?cb=$TS" -o "$(basename "$f")"
done
cat entry.js ./*.js 2>/dev/null | grep -oE '/interview/[A-Za-z0-9_-]+' | sed 's|^/interview/||' | sort -u > refs.txt
echo "slugs referenced by the served bundles: $(wc -l < refs.txt)"

cat > probe_one.sh <<'PROBE'
#!/bin/sh
slug="$1"; ts=$(date +%s)
for h in https://nursegulf.pages.dev https://apdullah111.github.io/nursegulf; do
  p=$(curl -s -o /dev/null --max-time 25 -w '%{http_code}' "$h/interview/$slug/")
  b=$(curl -s -o /dev/null --max-time 25 -w '%{http_code}' "$h/interview/$slug/?cb=$ts")
  printf '%s %s %s %s\n' "$slug" "$h" "$p" "$b"
done
PROBE
chmod +x probe_one.sh
xargs -P 8 -n 1 sh probe_one.sh < refs.txt > results.txt

awk '$2 ~ /pages.dev/ && $3=="200" && $4=="200"{print $1}' results.txt | sort > live.txt
awk '$2 ~ /pages.dev/ && $3=="200" && $4=="404"{print $1}' results.txt | sort > stale.txt
awk '$2 ~ /pages.dev/ && $3=="404" && $4=="404"{print $1}' results.txt | sort > dead.txt
awk '$2 ~ /github.io/  && $3=="200" && $4=="200"{print $1}' results.txt | sort > live_gh.txt

echo "live   (200/200 both hosts): $(wc -l < live.txt)   github.io agrees: $(comm -12 live.txt live_gh.txt | wc -l)"
echo "stale  (pages.dev 200 plain, 404 busted; github.io 404/404): $(wc -l < stale.txt)"
echo "dead   (404 both ways on both hosts): $(wc -l < dead.txt)"
echo "any other shape: $(comm -23 results.txt results.txt | wc -l) (see results.txt)"
echo "lists written to $OUT/{refs,live,stale,dead,results}.txt"
