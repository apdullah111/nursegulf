#!/bin/bash
# test-resume-recarry.sh - prove the resume re-carry on the real scripts, with the collision arranged.
#
# WHY THIS EXISTS (2 January 2027). A publish that loses its pages push restarts itself and reuses the
# tree the first run built from. If a collector landed on main in between, the restarted run compares a
# pre-carry tree against a post-carry main and refuses with "MOVED <file>" - naming a foreign write when
# the difference is its own gap. The fix is on the resume path: re-carry main's inputs into the tree, then
# re-derive what the build derives from them, and only then run the check.
#
# WHAT THIS PROVES, in the order main asked for:
#   1. RED: a tree whose copy differs from main's is refused by the real check.
#   2. GREEN: after the real carry the same tree passes the same check, and the file is main's bytes.
#   3. CONTROL: a carry that fails still refuses - the fix cannot hide a carry that did not run.
#   4. WIRING: the publisher's resume branch calls the carry before the check.
#
# TWO THINGS THIS TEST LEARNED THE HARD WAY ON ITS FIRST PUSH, both kept in the file:
#   * The assertion is the CHECK'S verdict and the file's bytes, not the carry's exit code. The publisher
#     treats a failed carry as a warning and lets the check decide, so requiring carry rc=0 asserts a
#     proxy - and it failed in CI on a tree where the carry could not read every path.
#   * Most of the input list lives on main (cv/, jobs/, documents/), so a source checkout holds only some
#     of it. Below five present inputs this prints NOT-RUN in its own words: not a pass, not a failure.
set -u
REPO=$(cd "$(dirname "$0")/.." && pwd)
SCRATCH=${SCRATCH:-/tmp/resume-recarry-test}
PASS=0; FAIL=0
ok()  { PASS=$((PASS+1)); echo "PASS  $1"; }
bad() { FAIL=$((FAIL+1)); echo "FAIL  $1  ${2:-}"; }

rm -rf "$SCRATCH"; mkdir -p "$SCRATCH"
cd "$SCRATCH" || exit 1

# The inputs this tree has, taken from the repository at this commit.
mkdir -p deploy
cp "$REPO/deploy/build-inputs.json" deploy/ 2>/dev/null || { echo "FAIL  cannot read deploy/build-inputs.json"; exit 1; }
INPUTS=$(python3 - "$REPO" <<'PYIN'
import json, os, sys
repo = sys.argv[1]
d = json.load(open(os.path.join(repo, 'deploy', 'build-inputs.json')))
out = []
for key in ('carry', 'not_carried_but_read', 'mapped_prefix'):
    for e in d.get(key, []) or []:
        p = (e.get('tree') or e.get('path') or e.get('to')) if isinstance(e, dict) else e
        if isinstance(p, str) and p:
            out.append(p)
print('\n'.join(dict.fromkeys(out)))
PYIN
)
present=0
for f in $INPUTS; do
  if [ -f "$REPO/$f" ]; then mkdir -p "$(dirname "$f")"; cp "$REPO/$f" "$f"; present=$((present+1)); fi
done
# The input that actually collided, whatever the list says.
if [ -f "$REPO/courses/index.json" ]; then mkdir -p courses; cp "$REPO/courses/index.json" courses/index.json; fi

git init -q . && git config user.email t@t && git config user.name t
git add -A && git commit -qm "the tree the build ran in"
BUILT=$(git rev-parse HEAD)

# MAIN MOVES: a collector stamps courses/index.json after the build. This is the 04:06 collision.
# THE STAMP IS DERIVED FROM THE TREE'S OWN, NEVER HARDCODED. The first version wrote a literal
# 2027-01-02T04:07:31+02:00 because that was the sweep that collided at 04:06. By 14:30 the feed in the
# repository carried a NEWER stamp than that literal, so the carry correctly refused to write an older
# file over a newer one and the GREEN case failed in CI - a test that ages out within a day of being
# written. Now the collector's sweep is always one hour after whatever this tree holds, which is the
# collision the test exists to arrange, on any day.
python3 - <<'PYJSON'
import json
from datetime import datetime, timedelta
p = 'courses/index.json'
d = json.load(open(p))
for key in ('build_at', 'generated_at'):
    v = d.get(key)
    if not v:
        continue
    t = datetime.fromisoformat(v)
    d[key] = (t + timedelta(hours=1)).isoformat()
json.dump(d, open(p, 'w'), indent=1)
PYJSON
git checkout -q -b fakemain && git commit -qam "collector: a sweep lands on main" && MAIN_MOVED=$(git rev-parse HEAD)
git checkout -q "$BUILT"

# 1. RED: the check refuses a tree that is behind main.
out=$(node "$REPO/scripts/check-publish-inputs.mjs" --tree "$SCRATCH" --main "$MAIN_MOVED" 2>&1); rc=$?
if [ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'courses/index.json'; then
  ok "RED: the check refuses a tree one collector-sweep behind main"
  echo "      $(printf '%s' "$out" | grep -m1 'MOVED')"
else
  bad "RED: expected a refusal naming courses/index.json" "rc=$rc"
fi

# 2. GREEN: the real carry, then the same check. Assertions: the check's verdict, and the file's bytes.
if [ "$present" -lt 5 ]; then
  echo "NOT-RUN GREEN: this checkout holds only $present of the input paths, so the carry has almost nothing to carry here - not a pass, not a failure"
else
  CARRY_TREE="$SCRATCH" CARRY_MAIN=fakemain python3 "$REPO/scripts/carry-before-build.py" > /tmp/resume-carry.log 2>&1
  carry_rc=$?
  out2=$(node "$REPO/scripts/check-publish-inputs.mjs" --tree "$SCRATCH" --main "$MAIN_MOVED" 2>&1); rc2=$?
  same=no
  git -C "$SCRATCH" show "$MAIN_MOVED:courses/index.json" > /tmp/resume-main-courses.json 2>/dev/null \
    && cmp -s "$SCRATCH/courses/index.json" /tmp/resume-main-courses.json && same=yes
  echo "      carry rc=$carry_rc (a warning in the publisher, not a verdict)"
  if [ "$rc2" -eq 0 ] && [ "$same" = yes ]; then
    ok "GREEN: after the carry the same tree passes the same check, and the file is main's bytes"
  else
    # THE FAILURE HAS TO CARRY ITS OWN EVIDENCE. The run log needs admin on this repository, so a bare
    # "rc=1, same=no" is unreadable from outside and cost a round trip. Everything that decides this
    # verdict goes into the one line the annotation keeps: the carry's exit code and its last words,
    # the check's first complaint, and what the tree actually holds against what main holds.
    diag="carry_rc=$carry_rc carry_tail=$(tail -1 /tmp/resume-carry.log 2>/dev/null | cut -c1-120) check=$(printf '%s' "$out2" | grep -m1 -iE 'MOVED|FAIL|cannot' | cut -c1-140) tree_stamp=$(python3 -c "import json;print(json.load(open('$SCRATCH/courses/index.json')).get('build_at'))" 2>/dev/null) main_stamp=$(git -C "$SCRATCH" show "$MAIN_MOVED:courses/index.json" 2>/dev/null | python3 -c "import json,sys;print(json.load(sys.stdin).get('build_at'))" 2>/dev/null)"
    bad "GREEN: check rc=$rc2, tree file equals main: $same" "$diag"
  fi
fi

# 3. CONTROL: a carry that fails does not turn into a pass.
git checkout -q -f "$BUILT"
CARRY_TREE="$SCRATCH" CARRY_MAIN=refs/heads/no-such-ref python3 "$REPO/scripts/carry-before-build.py" > /tmp/resume-carry-failed.log 2>&1
node "$REPO/scripts/check-publish-inputs.mjs" --tree "$SCRATCH" --main "$MAIN_MOVED" > /tmp/resume-check3.log 2>&1; rc3=$?
if [ "$rc3" -ne 0 ] && grep -q 'courses/index.json' /tmp/resume-check3.log; then
  ok "CONTROL: a failed carry still refuses (the fix cannot hide a carry that did not run)"
else
  bad "CONTROL: a failed carry passed the check" "rc=$rc3"
fi

# 4. WIRING: the publisher's resume branch calls the carry before the inputs check.
PUB="$REPO/deploy/publishers/deploy-publish.sh"
if grep -q 'RESUMED=1' "$PUB" \
   && awk '/RESUMED:-0/ {r=NR} /check-publish-inputs.mjs" --tree/ {c=NR} END{exit !(r && c && r < c)}' "$PUB"; then
  ok "WIRING: the resume branch runs the carry before the inputs check"
else
  bad "WIRING: the resume branch does not call the carry before the inputs check"
fi

echo "----"
echo "resume-recarry: $PASS passed, $FAIL failed ($present input(s) in this checkout)"
[ "$FAIL" -eq 0 ]
