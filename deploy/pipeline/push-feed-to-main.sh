#!/bin/bash
# Put the sweep's feed on main, and say why this is a separate step.
#
# /downloads/nightly/deploy-excludes.txt keeps scholarships/*.json out of the deploy rsync, because
# the jobs bot writes those paths straight to main and a publish that copied the build's older copy
# over the bot's newer one is how the two origins disagreed on 9 December. That rule is right, and it
# also means a publish cannot carry this feed: main only gets it by a commit, which is what the
# GitHub workflow does and what this script now does in the lane.
#
# Guarded both ways, because "last writer wins" is what caused the 9 December bug:
#   * it never overwrites a feed on main whose generated_at is newer than ours;
#   * it does nothing when main already holds these exact bytes.
#
# usage: push-feed-to-main.sh <source-sha>
# exit 0 = nothing left to do or done; exit 1 = something stopped it, which the nightly reports.
set -uo pipefail
TREE=${TREE:-/downloads/ng-final}
SRC=${SRC:-/downloads/pub/dist/scholarships/index.json}
SHA=${1:-}
URL=git@github.com:apdullah111/nursegulf.git
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=no"

[ -s "$SRC" ] || { echo "FEED PUSH FAILED: no built feed at $SRC" >&2; exit 1; }
[ -n "$SHA" ] || { echo "FEED PUSH FAILED: the source sha is required" >&2; exit 1; }
cd "$TREE" || { echo "FEED PUSH FAILED: no deploy tree at $TREE" >&2; exit 1; }

git fetch -q "$URL" main || { echo "FEED PUSH FAILED: could not fetch origin/main" >&2; exit 1; }
if ! git merge --ff-only -q FETCH_HEAD 2>/dev/null; then
  echo "STOPPED: the deploy tree cannot fast-forward to origin/main, so the feed was not touched." >&2
  exit 1
fi

ours=$(python3 -c "import json;print(json.load(open('$SRC'))['generated_at'])")
theirs=$(python3 -c "import json;print(json.load(open('scholarships/index.json')).get('generated_at',''))" 2>/dev/null)
if [ -n "$theirs" ] && [ "$theirs" \> "$ours" ]; then
  echo "FEED PUSH SKIPPED: main's feed ($theirs) is newer than this sweep ($ours)"
  exit 0
fi
if cmp -s "$SRC" scholarships/index.json; then
  echo "FEED PUSH: main already carries this feed ($ours)"
  exit 0
fi

cp "$SRC" scholarships/index.json || { echo "FEED PUSH FAILED: could not copy the feed into the tree" >&2; exit 1; }
git add scholarships/index.json
git -c user.name="NurseGulf deploy lane" -c user.email="deploy@nursegulf.invalid" commit -q -F - <<MSG
scholarships: the feed from the deploy lane's own sweep

The sweep now runs in the nightly before the build, and the deploy rsync keeps scholarships/*.json
out of its path because the jobs bot owns it. So the feed reaches main by this commit rather than by
the publish, with the repo file and the served file carrying the same bytes.

generated_at $ours.
(source $SHA)
MSG
git push "$URL" HEAD:main || { echo "FEED PUSH FAILED: the push was refused" >&2; exit 1; }
echo "FEED PUSHED: $(git log --oneline -1)"
exit 0
