#!/bin/bash
# install-live-cache.sh - put the repository's copies where they actually run.
#
# WHY (main, 28 December 2026). The publisher and the floor scripts exist twice: here, and on the
# deploy box. That is how three recycled boxes in one week could have taken the publisher with them,
# and it is also how a hand-edit on the box can become the version that runs and nobody notices - the
# live copy has no history and the repo has no vote. Installing from the repo at publish time makes
# the repository copy the one that runs, and makes a hand-edit on the box impossible to keep: the next
# publish replaces it.
#
# What it installs, and nothing else:
#   /downloads/nightly/deploy-publish.sh, check-hosts-agree.sh, ledger-publish-rows.sh, ledger-fold.sh
#   /downloads/ng-final/scripts/publish-lock-hold.sh, publish-lock-ref.sh,
#       dispatch-feeds-floor.sh, dispatch-liveness-floor.sh, dispatch-scholarships-floor.sh
#
# It prints every file it touched and says "identical" for the ones it did not. Exit 0 always: a
# publish must not stop because the installer could not write one file - but a file it could not write
# is printed as a WARN, because silence here is how a stale copy survives.
set -u
REPO_TREE=${REPO_TREE:-$(cd "$(dirname "$0")/.." && pwd)}
NIGHTLY=${NIGHTLY:-/downloads/nightly}
DEPLOY_TREE=${DEPLOY_TREE:-/downloads/ng-final}

install_one() {
  src=$1; dst=$2
  [ -f "$src" ] || { echo "install-live-cache: WARN no $src in the repository - nothing installed there"; return 0; }
  if [ -f "$dst" ] && cmp -s "$src" "$dst"; then
    echo "install-live-cache: identical  $dst"
    return 0
  fi
  if cp "$src" "$dst" 2>/dev/null; then
    chmod +x "$dst" 2>/dev/null
    echo "install-live-cache: installed  $dst  (from ${src#$REPO_TREE/})"
  else
    echo "install-live-cache: WARN could not write $dst - the copy on disk stays as it was"
  fi
  return 0
}

mkdir -p "$NIGHTLY" "$DEPLOY_TREE/scripts" 2>/dev/null

for f in deploy-publish.sh check-hosts-agree.sh ledger-publish-rows.sh ledger-fold.sh; do
  install_one "$REPO_TREE/deploy/pipeline/$f" "$NIGHTLY/$f"
done
for f in publish-lock-hold.sh publish-lock-ref.sh dispatch-feeds-floor.sh dispatch-liveness-floor.sh dispatch-scholarships-floor.sh; do
  install_one "$REPO_TREE/scripts/$f" "$DEPLOY_TREE/scripts/$f"
done
exit 0
