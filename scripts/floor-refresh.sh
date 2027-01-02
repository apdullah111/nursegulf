#!/bin/bash
# floor-refresh.sh <floor> <stamp-path>
#
# Start a floor run on origin/main, and move the checkout there when the only commits it holds are this
# floor's own stamps.
#
# WHY (main, 1 January 2027). The refresh used to stop at "FAIL HEAD has commits that are not on
# origin/main; refusing to move it". That is right for work of its own, but a floor stamp is not work: a
# run killed between its commit and its push - a 900s publish-lock hold ending in a timeout is exactly
# how it happened - leaves one stamp commit behind, and every later run then refuses until a person
# resets the tree by hand. Two runs on 1 January refused over a stamp four minutes old.
#
# THE BOUND, and it is deliberately narrow. The refresh may reset by itself only when EVERY commit it
# would drop is this floor's own stamp:
#   - no merge in the range,
#   - every subject is "<floor>: the floor says " and nothing else,
#   - every commit touches exactly one path, and that path is this floor's own stamp file.
# Anything else - another file, another floor's stamp, a merge, a subject that does not match - refuses
# with the sentence the old inline block printed. The floors that write no stamp (the feeds floor pushes
# a trigger and commits nothing) pass a stamp path that no commit can match, so they keep refusing.
#
# Usage: bash scripts/floor-refresh.sh forms state/liveness/forms-floor.json || exit 1
set -u

floor=${1:?floor name}
stamp=${2:?stamp path}

# A SHALLOW CHECKOUT MAKES AN OLD HEAD LOOK LIKE A REWRITE. The ancestry test below asks whether HEAD is
# an ancestor of origin/main, and in a shallow clone the graft cuts that ancestry short, so a tree whose
# HEAD is older than the graft reads as "commits that are not on origin/main" while holding nothing of
# its own. Deepen before deciding, so the test answers about the repository rather than about the depth
# of the clone.
if [ "$(git rev-parse --is-shallow-repository 2>/dev/null)" = "true" ]; then
  git fetch -q --deepen=300 origin main 2>/dev/null || true
fi

if ! git fetch -q origin main 2>/dev/null; then
  echo "FAIL could not fetch origin main"
  exit 1
fi

if git merge-base --is-ancestor HEAD origin/main; then
  if [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then
    echo "note the checkout is behind origin/main; moving to it before this run decides anything"
    git reset -q --hard origin/main || { echo "FAIL could not move the checkout to origin/main"; exit 1; }
  fi
  exit 0
fi

# DIVERGED. Decide whether everything on this side is this floor's own stamp.
stamp_only=1
why=""
if [ -n "$(git rev-list --merges origin/main..HEAD 2>/dev/null)" ]; then
  stamp_only=0
  why="the range carries a merge"
fi
for c in $(git rev-list origin/main..HEAD 2>/dev/null); do
  [ "$stamp_only" = 1 ] || break
  subj=$(git log -1 --format=%s "$c" 2>/dev/null)
  case "$subj" in
    "$floor: the floor says "*) : ;;
    *) stamp_only=0; why="commit ${c:0:10} is not a ${floor} floor stamp: ${subj:0:60}"; continue ;;
  esac
  paths=$(git diff-tree --no-commit-id --name-only -r "$c" 2>/dev/null)
  if [ "$paths" != "$stamp" ]; then
    stamp_only=0
    why="commit ${c:0:10} touches $(printf '%s' "${paths:-nothing}" | tr '\n' ' '), not only $stamp"
  fi
done

if [ "$stamp_only" != 1 ]; then
  echo "FAIL HEAD has commits that are not on origin/main; refusing to move it"
  echo "  $why"
  exit 1
fi

n=$(git rev-list --count origin/main..HEAD 2>/dev/null)
echo "the checkout holds $n ${floor} stamp commit(s) and nothing else; moving to origin/main, the run stamps its own"
git reset -q --hard origin/main || { echo "FAIL could not move the checkout to origin/main"; exit 1; }
exit 0
