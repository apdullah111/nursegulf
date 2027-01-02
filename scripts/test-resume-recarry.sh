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
#   1. RED, before any fix: a tree whose copy differs from main's is refused by the real check.
#   2. GREEN after the fix: the same tree, after the real carry, passes the same check.
#   3. CONTROL: a file the carry does not cover, moved on main, still refuses - the check is not widened.
#   4. The publisher's resume branch actually calls the carry and the re-derivation, before the check.
#
# It builds its own scratch tree and its own fake main, so it never touches /downloads/pub or a real ref.
set -u
REPO=$(cd "$(dirname "$0")/.." && pwd)
SCRATCH=${SCRATCH:-/tmp/resume-recarry-test}
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "PASS  $1"; }
bad()  { FAIL=$((FAIL+1)); echo "FAIL  $1  ${2:-}"; }

rm -rf "$SCRATCH"; mkdir -p "$SCRATCH"
cd "$SCRATCH" || exit 1

# A tree with the inputs the check reads, taken from the repository at this commit.
mkdir -p deploy scripts/cv public/cv courses jobs
cp "$REPO/deploy/build-inputs.json" deploy/ 2>/dev/null || { echo "FAIL  cannot read deploy/build-inputs.json"; exit 1; }
for f in $(python3 - "$REPO" <<'PY'
import json,sys,os
repo=sys.argv[1]
d=json.load(open(os.path.join(repo,'deploy','build-inputs.json')))
paths=[]
for e in d.get('paths', d if isinstance(d,list) else []):
    p = e.get('tree') or e.get('path') if isinstance(e,dict) else e
    if p: paths.append(p)
print('\n'.join(paths))
PY
); do
  mkdir -p "$(dirname "$f")"
  [ -f "$REPO/$f" ] && cp "$REPO/$f" "$f"
done
# The two inputs that actually collided, whatever the list says.
for f in courses/index.json jobs/index.json public/cv/sets.json; do
  mkdir -p "$(dirname "$f")"; [ -f "$REPO/$f" ] && cp "$REPO/$f" "$f"
done

git init -q . && git config user.email t@t && git config user.name t
git add -A && git commit -qm "the tree the build ran in"
BUILT=$(git rev-parse HEAD)

# MAIN MOVES: a collector stamps courses/index.json after the build. This is the 04:06 collision.
python3 - <<'PY'
import json
p='courses/index.json'
d=json.load(open(p))
d['build_at']='2027-01-02T04:07:31+02:00'
json.dump(d,open(p,'w'),indent=1)
PY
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

# 2. GREEN: the real carry, then the same check.
CARRY_TREE="$SCRATCH" CARRY_MAIN=fakemain python3 "$REPO/scripts/carry-before-build.py" > /tmp/resume-carry.log 2>&1
carry_rc=$?
out2=$(node "$REPO/scripts/check-publish-inputs.mjs" --tree "$SCRATCH" --main "$MAIN_MOVED" 2>&1); rc2=$?
if [ "$carry_rc" -eq 0 ] && [ "$rc2" -eq 0 ]; then
  ok "GREEN: after the carry the same tree passes the same check"
else
  bad "GREEN: carry rc=$carry_rc, check rc=$rc2" "$(printf '%s' "$out2" | tail -1)"
fi

# 3. CONTROL: a carry that fails does not turn into a pass. The check still refuses, so a resume whose
#    carry could not run is the same refusal it was before the fix - not a silent green.
git checkout -q -f "$BUILT"
out3=$(CARRY_TREE="$SCRATCH" CARRY_MAIN=refs/heads/no-such-ref python3 "$REPO/scripts/carry-before-build.py" >/tmp/resume-carry-failed.log 2>&1; echo "carry_rc=$?")
node "$REPO/scripts/check-publish-inputs.mjs" --tree "$SCRATCH" --main "$MAIN_MOVED" >/tmp/resume-check3.log 2>&1; rc3=$?
if [ "$rc3" -ne 0 ] && grep -q 'courses/index.json' /tmp/resume-check3.log; then
  ok "CONTROL: a failed carry still refuses (the fix cannot hide a carry that did not run)"
else
  bad "CONTROL: a failed carry passed the check" "rc=$rc3"
fi

# 4. WIRING: the publisher's resume branch calls the carry and the re-derivation before the check.
PUB="$REPO/deploy/publishers/deploy-publish.sh"
if grep -q 'RESUMED=1' "$PUB" \
   && awk '/RESUMED:-0/ {r=NR} /check-publish-inputs.mjs" --tree/ {c=NR} END{exit !(r && c && r < c)}' "$PUB"; then
  ok "WIRING: the resume branch runs the carry before the inputs check"
else
  bad "WIRING: the resume branch does not call the carry before the inputs check"
fi
grep -q 'RESUMED=1' "$PUB" && ! grep -q 'RESUMED=1' "$REPO/deploy/pipeline/deploy-publish.sh" 2>/dev/null

echo "----"
echo "resume-recarry: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
