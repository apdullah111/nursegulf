#!/bin/bash
# THE BUILD CYCLE, IN ONE FILE, IN ONE ORDER.
#
# Why this exists: the cycle is a sequence - check the tree, put it back to the commit, cut the build
# branch, build - and until now that sequence lived in a lane's memory. A sequence in someone's head is
# performed in a different order by the next lane, or by the same lane after a restart, or by someone
# who read half of a note. On 23 December the check was written, wired into the publisher, and then found
# to refuse correct work; it was reverted, and for an hour the only thing that would have kept it alive
# was remembering to call it. This script is that memory in a file.
#
# The order is not a parameter. There is no flag to skip a step, and DRY_RUN stops after the check
# without writing anything - a decision you can read without acting on it.
#
#   1. the tree must be what the last cycle left (scripts/check-tree-clean.mjs against the cycle record)
#   2. the tree goes back to the commit (git checkout -- .)
#
# WHY THE CHECK CAN TRUST THE RECORD'S HEAD, since a later reader will assume it is luck. The record
# names the HEAD it was made at, and the check runs while the tree is STILL ON THE PREVIOUS BUILD BRANCH,
# so the record made at that HEAD still matches. Source moving between cycles does not invalidate it,
# because the tree has not moved yet - the checkout that would move it is step 2, after the check. The
# ordering is what makes the binding true, not the freshness of the record: reverse these two steps and
# every cycle would find a record from another HEAD and refuse.
#   3. fetch, and cut the build branch from origin/source
#   4. build (build.sh runs the carry, records the dirt, and writes the marker)
#
# usage:
#   bash scripts/build-cycle.sh <log-path> [subject]
#   DRY_RUN=1 bash scripts/build-cycle.sh <log-path>     # the check only, nothing written
#
# exit 0  the build was launched (or, under DRY_RUN, the check passed)
# exit 1  a step refused; nothing after it ran
set -uo pipefail

LOG=${1:?usage: build-cycle.sh <log-path> [subject]}
SUBJ=${2:-build}
TREE=/downloads/pub
RECORD=$(dirname "$TREE")/.build-dirt-$(basename "$TREE").json
BRANCH=build-$(date -u +%H%M)

export GIT_SSH_COMMAND='ssh -i /home/sandbox/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=no'

echo "cycle: 1/4 the tree must be what the last cycle left"
node "$TREE/scripts/check-tree-clean.mjs" --tree "$TREE" --cycle-record "$RECORD"
rc=$?
if [ "$rc" -ne 0 ]; then
  echo "STOPPED at step 1: the tree is not what the last cycle left (exit $rc)." >&2
  echo "  Nothing was checked out, fetched or built. If the message above says there is no record for this" >&2
  echo "  tree at this HEAD, that is the first cycle after a restore or a hand-run build: clean the tree once" >&2
  echo "  with 'git -C $TREE checkout -- .' and run again. Any other message names the paths to look at." >&2
  exit 1
fi
if [ "${DRY_RUN:-0}" = "1" ]; then
  echo "DRY_RUN: the check passed; stopping before anything is written"
  exit 0
fi

echo "cycle: 2/4 the tree goes back to the commit"
# `git checkout -- .` restores files from the INDEX, so a staged change survives it - proved on the
# first run of this script, which left five staged paths behind and would have carried them into the
# build. Unstage first with a mixed reset, which moves no branch, then restore the files.
if ! git -C "$TREE" reset -q; then
  echo "STOPPED at step 2: could not unstage in $TREE. Nothing was fetched or built." >&2
  exit 1
fi
if ! git -C "$TREE" checkout -- .; then
  echo "STOPPED at step 2: git checkout -- . failed in $TREE. Nothing was fetched or built." >&2
  exit 1
fi
_left=$(git -C "$TREE" status --porcelain | grep -vc '^??')
if [ "${_left:-0}" -ne 0 ]; then
  echo "STOPPED at step 2: $_left tracked change(s) survived the restore, so this is not the commit." >&2
  git -C "$TREE" status --porcelain | grep -v '^??' | head -5 >&2
  exit 1
fi

echo "cycle: 3/4 fetch, and cut $BRANCH from origin/source"
# THE REFSPECS ARE NAMED, because this tree's remote.origin.fetch carries ONE refspec - source - so a
# plain `git fetch origin main` updates FETCH_HEAD and leaves refs/remotes/origin/main where it was. The
# first real run of this script found that the hard way: the build's mirror-copies gate compared the tree
# against a main ref an hour stale and refused, reporting a content disagreement that was really a ref
# that had not moved. Name both refs, so what the build reads from main is main.
if ! git -C "$TREE" fetch -q origin \
     "+refs/heads/source:refs/remotes/origin/source" \
     "+refs/heads/main:refs/remotes/origin/main"; then
  echo "STOPPED at step 3: the fetch failed. The tree is at the commit; nothing was built." >&2
  exit 1
fi
if ! git -C "$TREE" checkout -q -B "$BRANCH" origin/source; then
  echo "STOPPED at step 3: could not cut $BRANCH from origin/source. Nothing was built." >&2
  exit 1
fi

echo "cycle: 4/4 build ($SUBJ, branch $BRANCH, $(git -C "$TREE" rev-parse --short HEAD))"
exec bash /downloads/build.sh "$LOG"
