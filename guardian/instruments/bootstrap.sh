#!/bin/sh
# Restore the guardian's instruments from the guardian branch after a sandbox wipe.
# Read-only clone over https; no credential is needed or stored.
#
# Every instrument is copied twice: to /tmp/ng/inst as the canonical location, and to the legacy path
# the older notes use, so an instrument is never missing because a path changed. COVERAGE.md comes
# with them and says what each one does not cover.
set -e
CLONE=${CLONE:-/tmp/guardian}
if [ ! -d "$CLONE/.git" ]; then
  rm -rf "$CLONE"
  git clone -q -b guardian --depth 1 https://github.com/apdullah111/nursegulf.git "$CLONE"
else
  ( cd "$CLONE" && git fetch -q origin guardian && git reset -q --hard origin/guardian )
fi
# the built tree and the writer tips live on main and cf-root; deployclock and treeband need them
( cd "$CLONE" && git fetch -q --depth=1 origin '+refs/heads/*:refs/remotes/origin/*' 2>/dev/null || true )
INST="$CLONE/guardian/instruments"
mkdir -p /tmp/ng/inst /tmp/mo /tmp/ngrun /tmp/ng/uptime /tmp/ngrun/feeds
cp "$INST"/* /tmp/ng/inst/
for f in ex.py hb.py tiles.py acadgroup.py plancheck.py perf.py feedage.py; do
  cp "$INST/$f" /tmp/mo/$f
done
cp "$INST/edge-population.txt" /tmp/ng/inst/ 2>/dev/null || true
cp "$INST/feedsnap.sh" /tmp/ngrun/feedsnap.sh
cp "$INST/probe.sh" /tmp/ng/uptime/probe.sh
for f in textcheck.js measure.js nojs.js assetcheck.sh ivpop.sh; do
  cp "$INST/$f" /tmp/ng/$f
done
chmod +x /tmp/ng/inst/*.sh /tmp/ng/inst/*.js /tmp/ng/*.js /tmp/ng/*.sh /tmp/ng/uptime/probe.sh /tmp/ngrun/feedsnap.sh 2>/dev/null || true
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
