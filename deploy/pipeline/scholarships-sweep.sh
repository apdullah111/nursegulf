#!/bin/bash
# The scholarships sweep, run inside the deploy lane before the build.
#
# Why it lives here: the GitHub cron for this sweep is 02:00Z and it has fired twelve hours late,
# because GitHub delays scheduled workflows on low-activity repos. A feed that is half a day old
# looks healthy and is not. Running it in the nightly puts freshness on our own schedule.
#
# Rules this script keeps, from /downloads/nightly-integration.md:
#   * refresh.py rewrites public/scholarships/index.json in place (atomically, patch 0027);
#   * the lint must pass before anything is published;
#   * a sweep that reaches almost nothing is a failure, not a fresh feed - the workflow on main
#     carries the same rule, and the script alone does not enforce it;
#   * on any failure the committed feed is restored, so the nightly publishes the last good file
#     and records the failure instead of shipping a broken or empty one;
#   * the same bytes go to both trees, because the build copies public/ into the served tree and
#     a publish that copies an older index.json over a newer one is how the two origins disagreed
#     on 9 December.
#
# usage: scholarships-sweep.sh [logfile]
# exit: always 0; the outcome is in $STATUS and the log. A non-zero exit would stop the nightly,
# and a failed sweep is not a reason to skip the night's publish.
set -uo pipefail
TREE=${TREE:-/downloads/pub}
OTHER=${OTHER:-/downloads/root-tree}
FEED=public/scholarships/index.json
SCRIPT=public/scholarships/refresh.py
LOG=${1:-/tmp/sweep.log}
STATUS=${STATUS:-/tmp/sweep-status.txt}
cd "$TREE" || { echo "SWEEP FAILED: no tree at $TREE"; echo "FAILED: no tree at $TREE" > "$STATUS"; exit 0; }
: > "$LOG"

fail() {
  echo "SWEEP FAILED: $1"
  echo "FAILED: $1" > "$STATUS"
  git checkout -- "$FEED" 2>/dev/null
  # the other tree keeps its own committed copy; leave it alone rather than half-updating it
  exit 0
}

before=$(md5sum "$FEED" 2>/dev/null | cut -d' ' -f1)
before_entries=$(python3 -c "import json;print(len(json.load(open('$FEED'))['entries']))" 2>/dev/null)

start=$(date +%s)
python3 "$SCRIPT" >>"$LOG" 2>&1 || fail "refresh.py exited non-zero"
python3 "$SCRIPT" --lint >>"$LOG" 2>&1 || fail "the lint refused the feed"
python3 - "$FEED" "$before_entries" <<'PY' >>"$LOG" 2>&1 || fail "the sweep reached nothing, lost entries, or wrote something unreadable"
import json, sys
feed = json.load(open(sys.argv[1], encoding='utf-8'))
want = int(sys.argv[2] or 0)
sweep = feed.get('sweep') or {}
if not sweep.get('verified', 0) and not sweep.get('no_date', 0):
    raise SystemExit('sweep reached nothing: verified 0, no_date 0')
if len(feed.get('entries', [])) != want:
    raise SystemExit('entry count moved %d -> %d' % (want, len(feed.get('entries', []))))
print('SWEEP ok gen=%s verified=%s no_date=%s blocked=%s unreachable=%s unparsed=%s'
      % (feed.get('generated_at'), sweep.get('verified'), sweep.get('no_date'),
         sweep.get('blocked'), sweep.get('unreachable'), sweep.get('unparsed')))
PY
took=$(( $(date +%s) - start ))

after=$(md5sum "$FEED" | cut -d' ' -f1)
summary=$(grep -m1 '^SWEEP ok' "$LOG")
if [ "$before" = "$after" ]; then
  echo "SWEEP UNCHANGED (${took}s) $summary"
  echo "UNCHANGED: $summary" > "$STATUS"
  exit 0
fi

if [ -d "$OTHER/public/scholarships" ]; then
  cp "$FEED" "$OTHER/$FEED" || fail "could not copy the feed into $OTHER"
else
  fail "no $OTHER/$FEED to carry the same bytes"
fi
echo "SWEEP CHANGED (${took}s) $summary"
echo "CHANGED: $summary" > "$STATUS"
exit 0
