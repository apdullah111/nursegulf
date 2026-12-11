#!/bin/bash
# Put a jobs feed on main, guarded the way the scholarships feed is.
#
# The fault this exists for: main is what github.io serves, cf-root is what pages.dev serves, and
# nothing carried the jobs files between them, so on 10 December the two origins served two
# different builds of jobs/index.json with the same byte count (main 11:01:54, cf-root 10:30:48).
# The carry half of that is .github/workflows/jobs-carry.yml on main. This is the other half: the
# lane never writes a jobs feed to main when main already holds a newer one, and never writes a
# commit when the bytes are already there.
#
# usage: push-jobs-feed-to-main.sh <dir-with-jobs-files> <source-sha>
# exit 0 = nothing left to do or done; exit 1 = something stopped it.
set -uo pipefail
TREE=${TREE:-/downloads/ng-final}
SRC_DIR=${SRC_DIR:-/downloads/pub/dist}
SHA=${2:-}
URL=${URL:-git@github.com:apdullah111/nursegulf.git}
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=no"

FILES="jobs/index.json jobs/manifest.json jobs/teaching/index.json jobs/demonstrator/index.json"

[ -d "$SRC_DIR" ] || { echo "JOBS PUSH FAILED: no built tree at $SRC_DIR" >&2; exit 1; }
[ -n "$SHA" ] || { echo "JOBS PUSH FAILED: the source sha is required" >&2; exit 1; }
cd "$TREE" || { echo "JOBS PUSH FAILED: no deploy tree at $TREE" >&2; exit 1; }

git fetch -q "$URL" main || { echo "JOBS PUSH FAILED: could not fetch origin/main" >&2; exit 1; }
if ! git merge --ff-only -q FETCH_HEAD 2>/dev/null; then
  echo "STOPPED: the deploy tree cannot fast-forward to origin/main, so the jobs feed was not touched." >&2
  exit 1
fi

stamp() { python3 -c "import json,sys;print(json.load(open(sys.argv[1])).get('generated_at','') or '')" "$1"; }

changed=0
for f in $FILES; do
  src="$SRC_DIR/$f"
  [ -s "$src" ] || { echo "JOBS PUSH FAILED: no built file at $src" >&2; exit 1; }
  ours=$(stamp "$src")
  [ -n "$ours" ] || { echo "JOBS PUSH FAILED: $src carries no generated_at" >&2; exit 1; }
  theirs=$(stamp "$f" 2>/dev/null || true)
  if [ -n "$theirs" ] && [ "$theirs" \> "$ours" ]; then
    echo "JOBS PUSH SKIPPED $f: main carries $theirs, newer than this build's $ours"
    continue
  fi
  if cmp -s "$src" "$f"; then
    echo "JOBS PUSH: main already carries $f ($ours)"
    continue
  fi
  mkdir -p "$(dirname "$f")"
  cp "$src" "$f" || { echo "JOBS PUSH FAILED: could not copy $f into the tree" >&2; exit 1; }
  echo "JOBS PUSH: staged $f ($ours, main had ${theirs:-nothing})"
  changed=$((changed + 1))
done

if [ "$changed" = "0" ]; then
  echo "JOBS PUSH: nothing to commit"
  exit 0
fi

git add jobs/index.json jobs/manifest.json jobs/teaching/index.json jobs/demonstrator/index.json
git -c user.name="NurseGulf deploy lane" -c user.email="deploy@nursegulf.invalid" commit -q -F - <<MSG
jobs: the feed from the deploy lane's build

The jobs files reach main by this commit, with the repo file and the served file carrying the same
bytes, and .github/workflows/jobs-carry.yml then carries them to cf-root and source so pages.dev and
the next build serve the same feed github.io serves.
(source $SHA)
MSG
git push "$URL" HEAD:main || { echo "JOBS PUSH FAILED: the push was refused" >&2; exit 1; }
echo "JOBS PUSHED: $(git log --oneline -1)"
exit 0
