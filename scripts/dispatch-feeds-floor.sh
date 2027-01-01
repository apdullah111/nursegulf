#!/bin/bash
# The feeds floor: a push to feeds-refresh.trigger every five hours, so the feeds refresh on the one
# path that has ever worked.
#
# Why a push and not a cron: feeds-refresh.yml's own header records that its schedule is best-effort -
# runs 12 to 16 hours late, the old courses cron never firing, a fire due at 10:00Z producing no run.
# The two paths that do work are the publish dispatch (deploy-publish.sh writes this file as its last
# step) and the supervisor's overdue check, which runs once a day inside the build and so cannot be a
# five-hourly floor. A push to this path starts the workflow every time it is made.
#
# Why it lives here and not in a scheduler of its own: it runs from a task agent's five-hourly wake.
# That is a dependency on an agent being alive, and it is written down here rather than discovered
# later. The durable version is a Cloudflare Worker on a cron trigger calling the workflow dispatch
# endpoint with a token scoped to actions:write; it is not built because the token is the user's to
# create, and asking for it is only justified once this floor has been seen to fail.
#
# Two modes, because one shell call cannot wait fifteen minutes:
#   dispatch                     push the trigger, print the stamps it saw first
#   verify <before> [seconds]    poll for a feeds-refresh stamp to move past <before>
# The caller dispatches once, then runs verify in a loop, and reports only when verify never succeeds.
set -uo pipefail
REPO=${REPO:-/downloads/ng-final}
REMOTE=${REMOTE:-git@github.com:apdullah111/nursegulf.git}
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=no"
cd "$REPO" || { echo "FAIL no repo at $REPO"; exit 1; }
stamps() { for f in state/liveness/feeds-refresh.refresh-*.json; do jq -r .last_success "$f"; done | sort | tail -1; }
# START ON MAIN, NOT ON WHATEVER THE CHECKOUT HOLDS. This floor commits state under state/liveness/, and
# the collectors write the same files, so a run that starts on a stale tree makes its first commit on top
# of state that has since moved, loses its push, and then loses the rebase after it. Sync first, while
# nothing of ours is at stake. Behind: move to origin/main. Equal: nothing to do. DIVERGED (commits of
# ours on a base main has since rewritten, which should never be true at the start of a run): stop and
# say so rather than clobber them. Same block as the forms and documents floors (source e4045ca24).
# A SHALLOW CHECKOUT MAKES AN OLD HEAD LOOK LIKE A REWRITE. The ancestry test below asks whether HEAD is
# an ancestor of origin/main, and in a shallow clone the graft cuts that ancestry short, so a tree whose
# HEAD is older than the graft reads as "commits that are not on origin/main" while holding nothing of its
# own. Measured 1 January 2027: this tree carried 8 commits of history, and the guard refused twice in one
# afternoon over floor stamps a few hours old. Deepen before deciding, so the test answers about the
# repository rather than about the depth of the clone.
if [ "$(git rev-parse --is-shallow-repository 2>/dev/null)" = "true" ]; then
  git fetch -q --deepen=300 origin main 2>/dev/null || true
fi
if git fetch -q origin main 2>/dev/null; then
  if git merge-base --is-ancestor HEAD origin/main; then
    if [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then
      echo "note the checkout is behind origin/main; moving to it before this run decides anything"
      git reset -q --hard origin/main || { echo "FAIL could not move the checkout to origin/main"; exit 1; }
    fi
  else
    echo "FAIL HEAD has commits that are not on origin/main; refusing to move it"
    exit 1
  fi
else
  echo "FAIL could not fetch origin main"
  exit 1
fi
MODE=${1:-dispatch}

if [ "$MODE" = "verify" ]; then
  before=${2:?verify needs the stamps value printed by dispatch}
  budget=${3:-100}
  for i in $(seq 1 $((budget / 10))); do
    sleep 10
    git fetch -q origin main || continue
    # any of the three jobs moving is the run having started; one that finishes in seconds is still
    # a run, and checking only the slowest of the three would call that a miss
    now=$(for job in courses events scholarships; do
            git show "origin/main:state/liveness/feeds-refresh.refresh-$job.json" 2>/dev/null | jq -r .last_success
          done | sort | tail -1)
    if [ -n "$now" ] && [ "$now" \> "$before" ]; then
      echo "VERIFIED the feeds-refresh stamps moved: $before -> $now"
      exit 0
    fi
  done
  echo "PENDING no feeds-refresh stamp moved yet (before $before)"
  exit 1
fi

git fetch -q origin main || { echo "FAIL fetch origin main"; exit 1; }
if ! git rebase -q origin/main >/dev/null 2>&1; then
  echo "FAIL the tree is not on origin/main and does not rebase cleanly; not dispatching"
  exit 1
fi
before=$(stamps)
line="dispatched $(date -Iseconds) by floor-wake"
cat > feeds-refresh.trigger <<EOF
# Dispatch signal for feeds-refresh.yml. The publish rewrites the line below on every deploy;
# the workflow reads none of it and only watches this path.
$line
EOF
git add feeds-refresh.trigger
if ! git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "feeds: the floor dispatches a refresh ($line)"; then
  echo "FAIL commit"; exit 1
fi
for attempt in 1 2 3; do
  if [ -f "$(dirname "$0")/publish-lock-hold.sh" ]; then
    bash "$(dirname "$0")/publish-lock-hold.sh" \
      --lock-file "${PUBLISH_LOCK:-/tmp/nursegulf-publish.lock}" \
      --lock-ref "${PUBLISH_LOCK_REMOTE:-git@github.com:apdullah111/nursegulf.git}" "${PUBLISH_LOCK_REF:-refs/locks/publish}" \
      ${HOLD_DATA_AGE:+--data-age "$HOLD_DATA_AGE"} ${HOLD_DATA_BOUND:+--data-bound "$HOLD_DATA_BOUND"} \
      --record "${HOLD_RECORD:-/tmp/floor-publish-hold.json}" || true
  fi
  # Same rule as the four floors with a push_main(): a lost race is retried, a divergence is not
  # pushed (31 December 2026, main).
  if git merge-base --is-ancestor origin/main HEAD; then
    if git push -q "$REMOTE" HEAD:main; then break; fi
    echo "push rejected (attempt $attempt): main moved under this run, which is the race this retries"
  else
    echo "FAIL origin/main is not an ancestor of HEAD, so this is a divergence and not a lost race; refusing to push it"
    exit 1
  fi
  sleep $(( attempt * 5 ))
  git fetch -q origin main || { echo "FAIL fetch after rejection"; exit 1; }
  git rebase -q --autostash origin/main || { git rebase --abort 2>/dev/null; echo "FAIL rebase after rejection conflicted; aborted it rather than leaving the tree mid-rebase - every later fire will refuse until someone rebases it"; exit 1; }
  [ "$attempt" = "3" ] && { echo "FAIL push after 3 attempts"; exit 1; }
done
echo "dispatched: $line"
echo "stamps before: $before"
exit 0
