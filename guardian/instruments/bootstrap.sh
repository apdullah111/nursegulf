#!/bin/sh
# Restore the guardian's instruments from the guardian branch after a sandbox wipe.
# Read-only clone over https; no credential is needed or stored.
#
# Every instrument is copied twice: to /tmp/ng/inst as the canonical location, and to the legacy path
# the older notes use, so an instrument is never missing because a path changed. COVERAGE.md comes
# with them and says what each one does not cover.
# Idempotent and the only way an instrument exists: whatever is committed here is what a fresh
# box gets, and running it twice leaves the same state. Pull the branch first, always.
#
# ANYTHING THAT CAN FAIL HERE MUST EXIT NON-ZERO OR SAY "FAILED" IN WORDS (main, 18 Dec 2026 10:13
# Cairo). A recovery path that reports success while doing nothing is worse than one that fails,
# because the failure is what tells you to fix it. On 18 Dec this script died at its reset line with
# exit 128 for hours while every caller piped its output to tail and saw a clean-looking log - the
# same shape as the fetch piped through tail -1 that cost this project its liveness reading the same
# morning. Callers: run this with its exit code captured, never through a pipe.
#
# IT REFUSES WHEN HEAD IS NOT origin/guardian, AND THAT REFUSAL IS SOMETIMES CORRECT: mid-patch, a
# worktree or clone can legitimately sit on another commit. A refusal there is not a broken
# bootstrap; it is the script telling you the tree it just looked at is not the branch tip, so check
# what you are doing before you "fix" it.
set -e
CLONE=${CLONE:-/tmp/guardian}
if [ ! -d "$CLONE/.git" ]; then
  rm -rf "$CLONE"
  git clone -q -b guardian --depth 1 https://github.com/apdullah111/nursegulf.git "$CLONE"
else
  ( cd "$CLONE" && git fetch -q origin guardian ) || { echo "bootstrap: fetch failed"; exit 1; }
  # THE LIVE LEDGER OUTRANKS THE BRANCH HERE. Uncommitted rows are the only copy until they are
  # patched out to main, and a reset would delete them without a word. Keep the longer copy and say so.
  LEDGER="$CLONE/guardian/deploy-ledger.jsonl"
  KEEP=""
  if [ -f "$LEDGER" ]; then
    local_n=$(wc -l < "$LEDGER")
    branch_n=$( cd "$CLONE" && git show origin/guardian:guardian/deploy-ledger.jsonl 2>/dev/null | wc -l )
    if [ "$local_n" -gt "$branch_n" ]; then
      KEEP=$(mktemp); cp "$LEDGER" "$KEEP"
      echo "bootstrap: the live ledger has $local_n rows against $branch_n on the branch - keeping it and restoring it after the reset. PATCH THOSE ROWS OUT."
    fi
  fi
  # THE '--' IS LOAD-BEARING (18 Dec 2026). Without it, any path in the clone that looks like
  # origin/guardian makes the ref ambiguous and the whole recovery dies with exit 128 - which is what
  # happened when a worktree was accidentally created at origin/guardian inside this clone: the reset
  # aborted, /tmp/ng/inst was never rebuilt, and nothing noticed because the caller piped to tail.
  ( cd "$CLONE" && git reset -q --hard origin/guardian -- ) || { echo "bootstrap: reset failed"; exit 1; }
  if [ -n "$KEEP" ]; then cp "$KEEP" "$LEDGER"; rm -f "$KEEP"; fi
fi
# SAY WHAT THE CLONE IS, AND REFUSE TO CARRY ON IF IT IS NOT THE TIP: a stale clone is the failure
# this script exists to prevent, so it must not be able to finish quietly on one.
head_sha=$( cd "$CLONE" && git rev-parse --short HEAD )
tip_sha=$( cd "$CLONE" && git rev-parse --short origin/guardian )
[ "$head_sha" = "$tip_sha" ] || { echo "bootstrap: clone at $head_sha is not the branch tip $tip_sha"; exit 1; }
echo "bootstrap: clone at $head_sha, which is origin/guardian"

# the built tree and the writer tips live on main and cf-root; deployclock and treeband need them
( cd "$CLONE" && git fetch -q --depth=1 origin '+refs/heads/*:refs/remotes/origin/*' 2>/dev/null || true )
INST="$CLONE/guardian/instruments"
rm -rf /tmp/ng/inst
mkdir -p /tmp/ng/inst /tmp/mo /tmp/ngrun /tmp/ng/uptime /tmp/ngrun/feeds
cp "$INST"/* /tmp/ng/inst/
for f in ex.py hb.py tiles.py acadgroup.py plancheck.py perf.py feedage.py; do
  cp "$INST/$f" /tmp/mo/$f
done
cp "$CLONE/guardian/edge-population.txt" /tmp/ng/inst/ 2>/dev/null || cp "$INST/edge-population.txt" /tmp/ng/inst/ 2>/dev/null || true
cp "$INST/feedsnap.sh" /tmp/ngrun/feedsnap.sh
cp "$INST/probe.sh" /tmp/ng/uptime/probe.sh
for f in textcheck.js measure.js nojs.js assetcheck.sh ivpop.sh; do
  cp "$INST/$f" /tmp/ng/$f
done
# MANIFEST: every instrument that must exist. A missing one is reported by name and the script
# exits non-zero, because an instrument that silently vanishes is how today's eight were lost.
MANIFEST="deployclock.py edgeprobe.py treeband.py treeband-anchors.json hostdates.py workflows.py
perfbaseline.py anon401.py creditsread.py licence_scan.py asset_audit3.py documents_rights.py hostparity.py deployledger.py dmca.py ivcount.py
tiles3s.py scholcheck.py probe.sh assetcheck.sh textcheck.js nojs.js measure.js cdp.js sweep.js
simvitals4.js ivpop.sh feedsnap.sh ex.py hb.py tiles.py acadgroup.py plancheck.py perf.py feedage.py
count9.py sections.py prometric_rows.py sweeps.py jobcheck.py COVERAGE.md edge-population.txt pageink.py
bank_tell_gate.py keylength.py prerenderpin.py"
missing=""
for f in $MANIFEST; do
  # check the source, not just the destination: a leftover file from an earlier run would
  # otherwise make a manifest look complete on a box that restored nothing.
  if [ -f "$INST/$f" ] || [ -f "$CLONE/guardian/$f" ]; then
    [ -f "/tmp/ng/inst/$f" ] || missing="$missing $f"
  else
    missing="$missing $f"
  fi
done
chmod +x /tmp/ng/inst/*.sh /tmp/ng/inst/*.js /tmp/ng/*.js /tmp/ng/*.sh /tmp/ng/uptime/probe.sh /tmp/ngrun/feedsnap.sh 2>/dev/null || true
echo "pulled guardian: $(cd "$CLONE" && git log --oneline -1)"
echo "restored from $(cd "$CLONE" && git log --oneline -1)"
echo "canonical instrument dir: /tmp/ng/inst"
echo "ledger: $CLONE/guardian/STATE.md"
echo "coverage, and what each instrument does not cover: $INST/COVERAGE.md"
echo "run these to prove the restore:"
echo "  sh /tmp/ng/inst/probe.sh"
echo "  sh /tmp/ng/inst/assetcheck.sh https://nursegulf.pages.dev 8"
echo "  node /tmp/ng/inst/textcheck.js https://nursegulf.pages.dev"
echo "  node /tmp/ng/inst/nojs.js https://nursegulf.pages.dev"
echo "  node /tmp/ng/inst/measure.js https://nursegulf.pages.dev"
echo "  sh /tmp/ng/inst/ivpop.sh https://nursegulf.pages.dev /tmp/ivpop"
echo "  python3 /tmp/ng/inst/deployclock.py"
echo "  python3 /tmp/ng/inst/edgeprobe.py"
echo "  python3 /tmp/ng/inst/treeband.py"
echo "  python3 /tmp/ng/inst/hostdates.py"
echo "  python3 /tmp/ng/inst/workflows.py"
echo "  python3 /tmp/ng/inst/perfbaseline.py"
echo "  python3 /tmp/ng/inst/anon401.py"
echo "  python3 /tmp/ng/inst/creditsread.py"
echo "  python3 /tmp/ng/inst/licence_scan.py"
echo "  python3 /tmp/ng/inst/asset_audit3.py"
echo "  python3 /tmp/ng/inst/documents_rights.py"
echo "  python3 /tmp/ng/inst/hostparity.py"
echo "  python3 /tmp/ng/inst/deployledger.py"
echo "  python3 /tmp/ng/inst/prerenderpin.py"
if [ -n "$missing" ]; then
  echo "NOT-RESTORED:$missing"
  echo "These are not on the guardian branch yet, so a fresh box does not get them. Nothing here is"
  echo "silently absent: each one is a named gap until it is committed."
  exit 3
fi
echo "manifest complete: every instrument restored"
