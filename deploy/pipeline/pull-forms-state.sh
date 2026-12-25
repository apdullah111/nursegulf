#!/bin/bash
# Pull the published forms state back into the source tree BEFORE a build.
#
# The five-hourly watcher commits under forms/ on main: a fresh manifest, new
# validators, the check log, a re-dated page, and the removal of any document it
# quarantined. If the next deploy builds from a source tree that never saw those
# commits, rsync publishes the older manifest over the newer one and restores a
# document the watcher had taken down. That is the retention defect wearing the
# watcher's coat. So: deploy tree -> source tree for forms/, always, before build.
#
# usage: pull-forms-state.sh [source-tree] [deploy-tree]
set -euo pipefail
SRC=${1:-/downloads/block}
DEPLOY=${2:-/downloads/ng-final}
for f in manifest.json state.json log.jsonl index.html; do
  if [ -f "$DEPLOY/forms/$f" ]; then cp "$DEPLOY/forms/$f" "$SRC/forms/$f"; fi
done
mkdir -p "$SRC/forms/cache" "$DEPLOY/forms/cache"
rsync -a --exclude 'notices/' "$DEPLOY/forms/cache/" "$SRC/forms/cache/" 2>/dev/null || true
if [ -d "$DEPLOY/forms/files" ]; then
  mkdir -p "$SRC/forms/files"
  rsync -a --delete "$DEPLOY/forms/files/" "$SRC/forms/files/"
fi
echo "forms state pulled from $DEPLOY into $SRC"
