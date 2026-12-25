#!/bin/bash
# Read the published site back and compare it with what this build says should be there.
#
# The fault this exists for: a push that exits 0 is not evidence the site changed. The courses feed
# served 14 rows for a day while every deploy reported success, and the deploy's own fallback once
# printed "nothing to publish" and exited 0 while main had never received the commit.
#
# usage: verify-publish.sh <dist-dir> [site-base]
set -uo pipefail
DIST=${1:?dist dir}
SITE=${2:-https://apdullah111.github.io/nursegulf}
TRIES=${TRIES:-6}
WAIT=${WAIT:-15}

entry_of() { grep -o 'assets/index-[A-Za-z0-9_-]*\.js' "$1" | head -1; }

want_entry=$(entry_of "$DIST/index.html")
want_gen=$(python3 -c "import json;print(json.load(open('$DIST/courses/index.json'))['generated_at'])" 2>/dev/null)
want_rows=$(python3 -c "import json;print(len(json.load(open('$DIST/courses/index.json'))['courses']))" 2>/dev/null)
if [ -z "$want_entry" ] || [ -z "$want_gen" ]; then
  echo "VERIFY FAILED: the build has no entry chunk or no courses feed to compare against" >&2
  exit 1
fi
echo "== verifying the published site against this build: entry $want_entry, courses $want_rows rows at $want_gen"

for i in $(seq 1 "$TRIES"); do
  got_entry=$(curl -fsS "$SITE/?cb=$RANDOM$i" | grep -o 'assets/index-[A-Za-z0-9_-]*\.js' | head -1)
  got_feed=$(curl -fsS "$SITE/courses/index.json?cb=$RANDOM$i" 2>/dev/null)
  got_gen=$(printf '%s' "$got_feed" | python3 -c "import json,sys;print(json.load(sys.stdin).get('generated_at',''))" 2>/dev/null)
  got_rows=$(printf '%s' "$got_feed" | python3 -c "import json,sys;print(len(json.load(sys.stdin).get('courses',[])))" 2>/dev/null)
  echo "  try $i: served entry $got_entry, courses ${got_rows:-?} rows at ${got_gen:-?}"
  if [ "$got_entry" = "$want_entry" ] && [ "$got_gen" = "$want_gen" ] && [ "$got_rows" = "$want_rows" ]; then
    echo "VERIFIED: the published site is this build (entry $got_entry, courses $got_rows rows)"
    exit 0
  fi
  [ "$i" -lt "$TRIES" ] && sleep "$WAIT"
done

echo "VERIFY FAILED: the published site does not match this build after $TRIES reads." >&2
echo "  build: entry $want_entry, courses $want_rows rows at $want_gen" >&2
echo "  served: entry ${got_entry:-none}, courses ${got_rows:-?} rows at ${got_gen:-?}" >&2
exit 1
