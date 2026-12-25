#!/bin/bash
# ledger-fold.sh - the only writer of guardian/deploy-ledger.jsonl.
#
# Two moments, one file, append-only. The publish moment leaves rows in a pending file (written by
# deploy-publish.sh through ledger-publish-rows.sh); the served moment is a reading the lane takes
# with ledger-served-rows.py. This folds both into the ledger on source in one commit and pushes.
#
# Idempotent: a row already in the ledger - same host, same source, same at - is not written again,
# so a re-run after a failed push is safe.
#
# Usage: ledger-fold.sh <served-rows-file> [--pending FILE] [--worktree DIR] [--dry]
#   The worktree must be a checkout of source, clean, and will be reset to origin/source.
set -u
SERVED=${1:-}; shift || true
PENDING=/downloads/.ledger-publish-pending.jsonl
WORKTREE=/tmp/sw2
DRY=0
while [ $# -gt 0 ]; do
  case "$1" in
    --pending) PENDING=$2; shift 2 ;;
    --worktree) WORKTREE=$2; shift 2 ;;
    --dry) DRY=1; shift ;;
    *) echo "ledger-fold: unknown argument $1" >&2; exit 2 ;;
  esac
done
[ -n "$SERVED" ] && [ -f "$SERVED" ] || { echo "ledger-fold: no served rows file at '${SERVED:-}'" >&2; exit 2; }
git -C "$WORKTREE" rev-parse --git-dir >/dev/null 2>&1 || { echo "ledger-fold: $WORKTREE is not a git worktree" >&2; exit 2; }
LEDGER="$WORKTREE/guardian/deploy-ledger.jsonl"
[ -f "$LEDGER" ] || { echo "ledger-fold: no ledger at $LEDGER" >&2; exit 2; }

export GIT_SSH_COMMAND=${GIT_SSH_COMMAND:-'ssh -i /home/sandbox/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=no'}
git -C "$WORKTREE" fetch -q git@github.com:apdullah111/nursegulf.git "+refs/heads/source:refs/remotes/origin/source" || {
  echo "ledger-fold: cannot fetch origin/source; nothing written" >&2; exit 3; }
if [ -n "$(git -C "$WORKTREE" status --porcelain)" ]; then
  echo "ledger-fold: $WORKTREE has uncommitted changes; refusing to mix them into a ledger commit" >&2; exit 3
fi
git -C "$WORKTREE" reset -q --hard origin/source || exit 3

BEFORE=$(wc -l < "$LEDGER")
ADDED=$(python3 - "$LEDGER" "$PENDING" "$SERVED" <<'PY'
import json, os, sys
ledger, pending, served = sys.argv[1], sys.argv[2], sys.argv[3]
seen = set()
for line in open(ledger):
    line = line.strip()
    if not line:
        continue
    try:
        r = json.loads(line)
    except Exception:
        continue
    seen.add((r.get('host'), r.get('source'), r.get('at')))
new = []
for path in (pending, served):
    if not path or not os.path.exists(path):
        continue
    for line in open(path):
        line = line.strip()
        if not line:
            continue
        try:
            r = json.loads(line)
        except Exception:
            print('ledger-fold: skipping an unparseable line in %s' % path, file=sys.stderr)
            continue
        key = (r.get('host'), r.get('source'), r.get('at'))
        if key in seen:
            continue
        seen.add(key)
        new.append(json.dumps(r, sort_keys=True))
with open(ledger, 'a') as f:
    for r in new:
        f.write(r + '\n')
print(len(new))
PY
) || { echo "ledger-fold: the append failed; nothing committed" >&2; exit 4; }

if [ "$ADDED" = "0" ]; then
  echo "ledger-fold: nothing new to write ($BEFORE row(s) unchanged)"
  exit 0
fi
SRC=$(git -C "$WORKTREE" rev-parse HEAD)
echo "ledger-fold: appending $ADDED row(s) to $BEFORE, on source ${SRC:0:9}"
if [ "$DRY" = "1" ]; then
  echo "ledger-fold: dry run, nothing committed"
  git -C "$WORKTREE" checkout -q -- guardian/deploy-ledger.jsonl
  exit 0
fi
git -C "$WORKTREE" add guardian/deploy-ledger.jsonl || exit 5
git -C "$WORKTREE" -c user.name='deploy lane' -c user.email='deploy@local' \
  commit -q -m "ledger: $ADDED row(s) at source ${SRC:0:9} - publish and served halves" || {
  echo "ledger-fold: commit failed; nothing pushed" >&2; exit 5; }
if ! git -C "$WORKTREE" push -q git@github.com:apdullah111/nursegulf.git HEAD:source; then
  echo "ledger-fold: push failed; the commit exists locally and the pending file is untouched" >&2
  exit 6
fi
# only now, with the rows on source, is it safe to clear what was folded in
if [ -f "$PENDING" ]; then
  : > "$PENDING"
fi
echo "ledger-fold: $(wc -l < "$LEDGER") row(s) on source $(git -C "$WORKTREE" rev-parse --short HEAD)"
