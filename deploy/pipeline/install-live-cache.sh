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
# THE LIST IS THE PUBLISHER'S OWN PREFLIGHT LIST, not a list kept here (28 December 2026). The first
# version of this installer named deploy/pipeline/deploy-publish.sh as the publisher and installed it
# over the live one. That path is the 299-line abridged copy in the pipeline snapshot; the publisher is
# deploy/publishers/deploy-publish.sh, 2290 lines, and the publisher's own preflight refuses to run
# when the live copy is not that file. Two lists naming the same machinery, one of them wrong, is how a
# publish would have stopped at preflight with a reason that pointed at the box instead of at this file.
# So the pair list below is the preflight's, and the checks below prove the install did what it claims.
#
# What it installs, and nothing else:
#   deploy/publishers/publish-cfroot.sh          -> /downloads/publish-cfroot.sh
#   deploy/publishers/deploy-publish.sh          -> /downloads/nightly/deploy-publish.sh
#   deploy/publishers/carry-collector-owned.sh   -> /downloads/carry-collector-owned.sh
#   deploy/pipeline/check-hosts-agree.sh         -> /downloads/nightly/check-hosts-agree.sh
#   deploy/pipeline/ledger-publish-rows.sh       -> /downloads/nightly/ledger-publish-rows.sh
#   deploy/pipeline/ledger-fold.sh               -> /downloads/nightly/ledger-fold.sh
#   deploy/pipeline/assets-union.py              -> /downloads/nightly/assets-union.py
#       (added 31 December 2026: the live copy carried a 26 December change that never reached the
#        repository, and the preflight could only record it as live-only. A file that runs on every
#        publish belongs in this list.)
#   scripts/publish-lock-hold.sh, publish-lock-ref.sh, dispatch-feeds-floor.sh,
#       dispatch-liveness-floor.sh, dispatch-scholarships-floor.sh -> /downloads/ng-final/scripts/
#
# It prints every file it touched with the byte count before and after, and says "identical" for the
# ones it did not, because a silent 150KB-to-15KB replacement is exactly the mistake this file made
# once. Exit 0 always: a publish must not stop because the installer could not write one file - but a
# file it could not write, or could not verify, is printed as a WARN, because silence here is how a
# stale copy survives.
set -u
REPO_TREE=${REPO_TREE:-$(cd "$(dirname "$0")/.." && pwd)}
NIGHTLY=${NIGHTLY:-/downloads/nightly}
DEPLOY_TREE=${DEPLOY_TREE:-/downloads/ng-final}
ROOT=${ROOT:-/downloads}

_sha() { sha256sum "$1" 2>/dev/null | cut -d' ' -f1; }
_bytes() { wc -c < "$1" 2>/dev/null | tr -d ' '; }

# A file is only installed if it is the program it claims to be. The publisher is the one that must be
# right: an abridged copy of it publishes half a site and says PUBLISHED. So the candidate is read
# before it is placed, and a candidate that fails is not placed at all - the live copy stays, and the
# publisher's preflight then refuses the publish loudly rather than running the wrong program.
_is_publisher() {
  local f=$1
  grep -q 'PUBLISH COMPLETE' "$f" 2>/dev/null || return 1
  grep -q 'publish-cfroot' "$f" 2>/dev/null || return 1
  grep -q 'check-hosts-agree' "$f" 2>/dev/null || return 1
  return 0
}

install_one() {
  local src=$1 dst=$2 guard=${3:-}
  if [ ! -f "$src" ]; then
    echo "install-live-cache: WARN no $src in the repository - nothing installed there"; return 0
  fi
  if [ -n "$guard" ] && ! "$guard" "$src"; then
    echo "install-live-cache: WARN $src is not the program it claims to be (missing PUBLISH COMPLETE, publish-cfroot or check-hosts-agree) - NOT installed, the copy on disk stays as it was"
    return 0
  fi
  if [ -f "$dst" ] && cmp -s "$src" "$dst"; then
    echo "install-live-cache: identical  $dst"
    return 0
  fi
  local before after
  before=$([ -f "$dst" ] && _bytes "$dst" || echo 0)
  if cp "$src" "$dst" 2>/dev/null; then
    chmod +x "$dst" 2>/dev/null
    after=$(_bytes "$dst")
    echo "install-live-cache: installed  $dst  (from ${src#$REPO_TREE/}, ${before} -> ${after} bytes)"
  else
    echo "install-live-cache: WARN could not write $dst - the copy on disk stays as it was"
  fi
  return 0
}

mkdir -p "$NIGHTLY" "$DEPLOY_TREE/scripts" 2>/dev/null

# The publisher's preflight list, in the publisher's order.
install_one "$REPO_TREE/deploy/publishers/publish-cfroot.sh"          "$ROOT/publish-cfroot.sh"
install_one "$REPO_TREE/deploy/publishers/deploy-publish.sh"          "$NIGHTLY/deploy-publish.sh" _is_publisher
install_one "$REPO_TREE/deploy/publishers/carry-collector-owned.sh"   "$ROOT/carry-collector-owned.sh"
install_one "$REPO_TREE/deploy/pipeline/check-hosts-agree.sh"         "$NIGHTLY/check-hosts-agree.sh"
install_one "$REPO_TREE/deploy/pipeline/ledger-publish-rows.sh"       "$NIGHTLY/ledger-publish-rows.sh"
install_one "$REPO_TREE/deploy/pipeline/ledger-fold.sh"               "$NIGHTLY/ledger-fold.sh"
install_one "$REPO_TREE/deploy/pipeline/assets-union.py"              "$NIGHTLY/assets-union.py"

for f in publish-lock-hold.sh publish-lock-ref.sh dispatch-feeds-floor.sh dispatch-liveness-floor.sh dispatch-scholarships-floor.sh; do
  install_one "$REPO_TREE/scripts/$f" "$DEPLOY_TREE/scripts/$f"
done

# THE INSTALL IS VERIFIED, not asserted: every pair above is compared again, live against repository,
# and a pair that does not match is a WARN naming both hashes. The publisher's preflight makes the same
# comparison and refuses the publish, so this is the second reader of the same fact - one that runs
# before the work rather than after the build.
_verify() {
  local src=$1 dst=$2
  [ -f "$src" ] || return 0
  local a b
  a=$(_sha "$src"); b=$(_sha "$dst")
  if [ -n "$a" ] && [ "$a" = "$b" ]; then
    echo "install-live-cache: verified   $dst  sha256 ${a:0:16}"
  else
    echo "install-live-cache: WARN NOT VERIFIED $dst  repo ${a:0:16} live ${b:-MISSING} - the publish's preflight will refuse this"
  fi
}
_verify "$REPO_TREE/deploy/publishers/publish-cfroot.sh"        "$ROOT/publish-cfroot.sh"
_verify "$REPO_TREE/deploy/publishers/deploy-publish.sh"        "$NIGHTLY/deploy-publish.sh"
_verify "$REPO_TREE/deploy/publishers/carry-collector-owned.sh" "$ROOT/carry-collector-owned.sh"
_verify "$REPO_TREE/deploy/pipeline/check-hosts-agree.sh"       "$NIGHTLY/check-hosts-agree.sh"
_verify "$REPO_TREE/deploy/pipeline/ledger-publish-rows.sh"     "$NIGHTLY/ledger-publish-rows.sh"
_verify "$REPO_TREE/deploy/pipeline/ledger-fold.sh"             "$NIGHTLY/ledger-fold.sh"
_verify "$REPO_TREE/deploy/pipeline/assets-union.py"            "$NIGHTLY/assets-union.py"
for f in publish-lock-hold.sh publish-lock-ref.sh dispatch-feeds-floor.sh dispatch-liveness-floor.sh dispatch-scholarships-floor.sh; do
  _verify "$REPO_TREE/scripts/$f" "$DEPLOY_TREE/scripts/$f"
done
exit 0
