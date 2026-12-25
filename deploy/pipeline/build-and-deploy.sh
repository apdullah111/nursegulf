#!/bin/bash
# Build and publish, with the collector's feed refreshed first.
#
# The fault this exists for: the build reads public/jobs/index.json, which is a copy of the
# collector's feed left behind by an earlier run. A two-day-old copy is a perfectly valid input -
# the guard passes it because the number is healthy - so the built pages advertise counts that are
# days out of date while everything reports green. Refreshing from main first makes that impossible
# rather than relying on somebody remembering.
#
# usage: build-and-deploy.sh <source-worktree> <deploy-tree> <commit-message-prefix>
set -uo pipefail
SRC=${1:?source worktree}; TREE=${2:?deploy tree}; MSG=${3:?commit message prefix}
URL=git@github.com:apdullah111/nursegulf.git
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"

cd "$SRC" || exit 1
git fetch -q "$URL" main:refs/remotes/ng/main || { echo "STOPPED: could not fetch main"; exit 1; }
git show refs/remotes/ng/main:jobs/index.json > public/jobs/index.json || { echo "STOPPED: no jobs/index.json on main"; exit 1; }
rows=$(node -e "const d=require('./public/jobs/index.json');console.log((d.countries||[]).reduce((n,c)=>n+(c.count||(c.jobs||[]).length),0))")
echo "feed refreshed from main: $rows rows"

npm run build:site || { echo "STOPPED: build failed"; exit 1; }

sha=$(git rev-parse --short HEAD)
bash /downloads/nightly/deploy-publish.sh "$SRC/dist" "$TREE" "$MSG (source $sha)"

status=$?
if [ "$status" -ne 0 ]; then
  # A build identical to what is already deployed is not a failure: the rsync changed nothing, so
  # there is nothing to commit. Say that plainly instead of leaving a red exit that means "no change".
  if git -C "$TREE" diff --quiet && git -C "$TREE" diff --cached --quiet; then
    # The tree having no uncommitted diff does NOT mean the site was updated. It also happens when
    # deploy-publish committed the tree and then failed to push, which is how a deploy once printed
    # "nothing to publish" and exited 0 while main had never received the commit. The only thing
    # that settles it is main's own head: if the tree's commit is not on main, main was not updated.
    tree_head=$(git -C "$TREE" rev-parse HEAD)
    remote_main=$(git -C "$TREE" ls-remote "$URL" refs/heads/main 2>/dev/null | cut -f1)
    if [ -n "$remote_main" ] && [ "$tree_head" = "$remote_main" ]; then
      echo "nothing to publish: main already carries this build ($tree_head) (source $sha)"
      git push "$URL" HEAD:source || { echo "STOPPED: nothing to publish, but the source push failed"; exit 1; }
      echo "source branch: $(git rev-parse --short HEAD)"
      exit 0
    fi
    echo "STOPPED: MAIN WAS NOT UPDATED." >&2
    echo "  the served tree holds ${tree_head:0:8}, remote main is ${remote_main:0:8} - the publish did not land." >&2
    echo "  deploy-publish exited $status; the tree has no uncommitted diff, so the commit exists but was not pushed." >&2
    git push "$URL" HEAD:source 2>/dev/null || true
    exit 1
  fi
  echo "STOPPED: deploy-publish exited $status"
  exit "$status"
fi

# The source branch is what a reviewer reads and what a re-cut is made against. Push it in the same
# run that publishes, so main can never carry build output whose source exists only on this machine.
git push "$URL" HEAD:source || { echo "STOPPED: main published but the source branch push failed"; exit 1; }
echo "source branch: $(git rev-parse --short HEAD)"

# A push that exits 0 is not evidence the site changed: Pages takes time and a stale read proves
# nothing. Read the published site back and compare it with this build, retrying until it settles.
bash /downloads/nightly/verify-publish.sh "$SRC/dist" || {
  echo "STOPPED: main was updated but the published site does not match this build" >&2
  exit 1
}
