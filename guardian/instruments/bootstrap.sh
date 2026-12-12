#!/bin/sh
# Restore the guardian's instruments from the guardian branch after a sandbox wipe.
# Read-only clone over https; no credential is needed or stored.
set -e
CLONE=/tmp/guardian
if [ ! -d "$CLONE/.git" ]; then
  rm -rf "$CLONE"
  git clone -q -b guardian --depth 1 https://github.com/apdullah111/nursegulf.git "$CLONE"
else
  ( cd "$CLONE" && git pull -q --ff-only )
fi
mkdir -p /tmp/mo /tmp/ngrun /tmp/ng/uptime /tmp/ngrun/feeds
for f in ex.py hb.py tiles.py acadgroup.py plancheck.py; do
  cp "$CLONE/guardian/instruments/$f" /tmp/mo/$f
done
cp "$CLONE/guardian/instruments/feedsnap.sh" /tmp/ngrun/feedsnap.sh
cp "$CLONE/guardian/instruments/probe.sh" /tmp/ng/uptime/probe.sh
chmod +x /tmp/ng/uptime/probe.sh /tmp/ngrun/feedsnap.sh
echo "restored from $(cd "$CLONE" && git log --oneline -1)"
echo "ledger: $CLONE/guardian/STATE.md"
