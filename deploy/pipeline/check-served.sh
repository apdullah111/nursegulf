#!/usr/bin/env bash
# Deploy assertion: the served JavaScript must PARSE. A 200 says the server served
# something, not that the page works. Run after every push, before calling it done.
# Usage: bash /downloads/nightly/check-served.sh [base-url]
set -u
BASE="${1:-https://apdullah111.github.io/nursegulf}"
TMP=$(mktemp -d)
fail=0
check() {
  local url="$1" name="$2"
  local code
  code=$(curl -s -o "$TMP/$name" -w '%{http_code}' "$url?cb=$RANDOM")
  if [ "$code" != "200" ]; then echo "FAIL $name http=$code"; fail=1; return; fi
  if node --check "$TMP/$name" 2>"$TMP/$name.err"; then
    echo "ok   $name $(stat -c%s "$TMP/$name") bytes parses"
  else
    echo "FAIL $name does not parse:"; head -3 "$TMP/$name.err"; fail=1
  fi
  if grep -q '^<<<<<<<\|^>>>>>>>' "$TMP/$name"; then echo "FAIL $name contains conflict markers"; fail=1; fi
}
# the app bundle named by the served index.html
CHUNK=$(curl -s "$BASE/?cb=$RANDOM" | grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' | head -1)
[ -n "$CHUNK" ] && check "$BASE/$CHUNK" "$(basename "$CHUNK")" || { echo "FAIL could not find the served chunk"; fail=1; }
for f in auth/ng-auth.js auth/ng-redeem.js; do check "$BASE/$f" "$(basename "$f")"; done
rm -rf "$TMP"
if [ "$fail" = "0" ]; then echo "== served javascript parses"; else echo "== SERVED JAVASCRIPT FAILED"; fi
exit "$fail"
