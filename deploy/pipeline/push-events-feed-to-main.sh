#!/bin/bash
# Put the events feed on main, guarded the way the jobs feed is.
#
# The fault this exists for: /downloads/nightly/deploy-excludes.txt excludes events/*.json from the
# github.io deploy, so the prune that removed three ended events reached pages.dev (Cloudflare builds
# cf-root) and could never reach main. On 10 December github.io served 12 rows generated 09 Dec with
# two ended events still clickable, while pages.dev served 9 rows generated the same morning, and the
# build was green on both sides. An exclude list keeps doing that silently, so the feed is carried to
# main on its own commit here instead of being left to the deploy.
#
# usage: push-events-feed-to-main.sh <source-sha>
# exit 0 = nothing left to do or done; exit 1 = something stopped it.
set -uo pipefail
TREE=${TREE:-/downloads/ng-final}
SRC_DIR=${SRC_DIR:-/downloads/pub/dist}
SHA=${1:-}
URL=${URL:-git@github.com:apdullah111/nursegulf.git}
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=no"

FILES="events/index.json"

[ -d "$SRC_DIR" ] || { echo "EVENTS PUSH FAILED: no built tree at $SRC_DIR" >&2; exit 1; }
[ -n "$SHA" ] || { echo "EVENTS PUSH FAILED: the source sha is required" >&2; exit 1; }
cd "$TREE" || { echo "EVENTS PUSH FAILED: no deploy tree at $TREE" >&2; exit 1; }

git fetch -q "$URL" main || { echo "EVENTS PUSH FAILED: could not fetch origin/main" >&2; exit 1; }
if ! git merge --ff-only -q FETCH_HEAD 2>/dev/null; then
  echo "STOPPED: the deploy tree cannot fast-forward to origin/main, so the events feed was not touched." >&2
  exit 1
fi

stamp() { python3 -c "import json,sys;print(json.load(open(sys.argv[1])).get('generated_at','') or '')" "$1"; }
count() { python3 -c "import json,sys;d=json.load(open(sys.argv[1]));print(len(d.get('events') or []))" "$1"; }

changed=0
for f in $FILES; do
  src="$SRC_DIR/$f"
  [ -s "$src" ] || { echo "EVENTS PUSH FAILED: no built file at $src" >&2; exit 1; }
  ours=$(stamp "$src")
  [ -n "$ours" ] || { echo "EVENTS PUSH FAILED: $src carries no generated_at" >&2; exit 1; }
  theirs=$(stamp "$f" 2>/dev/null || true)
  if [ -n "$theirs" ] && [ "$theirs" \> "$ours" ]; then
    echo "EVENTS PUSH SKIPPED $f: main carries $theirs, newer than this build's $ours"
    continue
  fi
  if cmp -s "$src" "$f"; then
    echo "EVENTS PUSH: main already carries $f ($ours, $(count "$f") events)"
    continue
  fi
  mkdir -p "$(dirname "$f")"
  cp "$src" "$f" || { echo "EVENTS PUSH FAILED: could not copy $f into the tree" >&2; exit 1; }
  echo "EVENTS PUSH: staged $f ($ours, $(count "$f") events; main had ${theirs:-nothing}, $(count "$f" 2>/dev/null || echo '?') rows)"
  changed=$((changed + 1))
done

if [ "$changed" = "0" ]; then
  echo "EVENTS PUSH: nothing to commit"
  exit 0
fi

git add events/index.json
git -c user.name="NurseGulf deploy lane" -c user.email="deploy@nursegulf.invalid" commit -q -F - <<MSG
events: the pruned feed from the deploy lane's build

The events feed reaches main by this commit because the github.io deploy excludes events/*.json and
would otherwise serve the previous generation forever while the build stayed green.
(source $SHA)
MSG
git push "$URL" HEAD:main || { echo "EVENTS PUSH FAILED: the push was refused" >&2; exit 1; }
echo "EVENTS PUSHED: $(git log --oneline -1)"
exit 0
