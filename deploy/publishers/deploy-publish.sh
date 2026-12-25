#!/bin/bash
# Deploy and publish with the served-tree audit as a hard gate, in two phases.
#
# The fault this exists for: HTML and hashed assets are separate files, swapped by one push and
# served per-file through a CDN. A reader who gets the new HTML before the chunk it names is
# reachable sees a page whose entry 404s. The page's own bootstrap now catches that, but catching a
# failure is worse than never having one: so the assets go up first, and the HTML that references
# them only goes up once the new entry chunk answers 200 from the live URL. Old HTML keeps working
# through the window because the tree retains the previous build's assets.
#
# usage: deploy-publish.sh <dist-dir> <tree-dir> <commit-message>
set -uo pipefail
DIST=${1:?dist dir}; TREE=${2:?tree dir}; MSG=${3:?commit message}

# THE SOURCE TREE, resolved once at the top and used by both the carry block below and the tell gate
# near the end. Until 17 December it was assigned only inside the carry subshell, so the gate - which
# runs outside that subshell - hit `set -u`, the command substitution failed with empty output and
# exit 1, and the publish printed "REFUSED this batch" for a batch the gate never opened. Nothing was
# committed or pushed, so the stop was right; the reason was not. A gate that names the wrong cause is
# its own defect, and the discrimination at the gate now requires the gate's own verdict before it
# calls a stop a refusal.
SRC_TREE=$(cd "$(dirname "$DIST")" && pwd) || { echo "STOPPED: cannot resolve the source tree from $DIST. Nothing committed, nothing pushed." >&2; exit 1; }

# ---- A PUBLISH THAT DID NOT FINISH SAYS SO, AND THE NEXT ONE REFUSES TO BUILD ON IT -------------------
# On 18 December a publish completed its two main phases and died in the cf-root phase: the log ended at
# "build launched at 16:36:33" with no push and no failure line. main moved, cf-root did not, the two hosts
# served different content, and every gate that ran had passed. It was found by a person reading cf-root by
# hand, which is not a detection method. So the phase is written down as it happens, and a run that starts
# while that record exists refuses instead of discovering it three phases in.
PUB_STATE=/downloads/.publish-state
# THE RECORD BELONGS TO A RUN, NOT TO THE FILE. On 18 December this guard refused a publish twice for a
# record its own parent process had written. A rejected push makes the publisher rebase and restart
# itself ("restarting so the gates re-run"), and the restarted process could not tell its own record
# from a dead run's, so every rejected push after the assets phase ended in a stop that blamed "a
# previous publish" when it was this one.
# So the record carries a run id and a restart carries it through: a live run may resume itself, a dead
# run still blocks. A record written before this change carries no run id, which is not this run's, so
# it still blocks - absence is not agreement here either.
# A RECORD CAN OUTLIVE THE WORK IT NAMES. On 20 December a publish finished - its log ends with the
# final "PUBLISHED (pages.dev)" line - and then hung in cleanup for eleven minutes without exiting,
# leaving this record behind; the next two publishes refused on it. So a record on disk is not proof
# that a publish is running: before believing it, read the run id's own log for a final PUBLISHED line
# and check whether the process named by the id is still alive. Reconcile what it names - write what
# you found, with the evidence, to /downloads/.publish-state-reconcile.txt - and only then remove the
# file. Both reconciliations that night are in that file and name their run ids.
#
# THE TEST A PERSON APPLIES BEFORE CLEARING A RECORD. Not "it looks old" and not "the site is fine":
#   1. Read the record. It names the phase it reached (phase=started|assets|pages), the time, the source
#      sha it was publishing, and the run id.
#   2. Find that run's log - the publisher is always started with one, and the record does not carry its
#      path, so the log's own first line plus the run id is what identifies it.
#   3. Is the process for that run id still alive (pgrep on the run id)? If it is, stop: the record is
#      true and the publish is working.
#   4. Does the log carry a final "PUBLISHED (<phase>)" line for the phase the record names, and a commit
#      on main for it? If it does NOT, that phase did nothing: no commit, no push, nothing to undo, and
#      the record is safe to clear once you have written down why.
#   5. If it DOES, the work is on main. Clearing the record now would hide a half-published site: check
#      the cf-root half ("PUBLISHED (pages.dev)", "PUBLISH COMPLETE", the hosts-agree gate) and finish or
#      record the divergence before anything is removed. A record whose phase published but whose cf-root
#      half did not is the 18 December case, and the answer there was to run the missing half, not to clear.
#   6. Write what you found - the record's contents, the log path, the deciding lines - to
#      /downloads/.publish-state-reconcile.txt, then remove the record and publish again.
# Two worked examples from 20 December, both in that file:
#   * a publish started at 07:32 refused at its own machinery check - the live copy of this script did not
#     match the source commit being published, because publisher commits had landed after that build -
#     and left "phase=started ... run=1797744730-52951" behind. Its log (/tmp/pub-0732.log) ends
#     "STOPPED: live machinery does not match this commit" with EXIT=1 and has no PUBLISHED line: step 4
#     says clear it, which is what was done, and the next publish then ran.
#   * the record is not the fault and not the fix: the same file also holds a record from a publish that
#     finished, hung in cleanup for eleven minutes and never exited, which the next two publishes refused
#     on. Step 3 could not see a live process and step 4 could see the PUBLISHED line - both readings were
#     needed to tell "dead before doing anything" from "dead after doing everything".
#
# A FILE THIS PUBLISH REMOVES KEEPS ANSWERING AT THE EDGE, for up to seven days. The deployment drops it
# at once and the edge can go on serving it for the rest of the shared TTL: on 20 December /cv/req-LB.json
# was 404 on pages.dev's own deployment and still a HIT at the edge, age 258s, cache-control
# public, s-maxage=604800, after the commit that removed it. That week is not a policy anyone chose here.
# It is Cloudflare's default shared TTL for static assets, inherited rather than decided, and what it
# buys - a week of edge caching for everything not overridden - is the reason nobody has turned it off.
# public/_headers overrides it only where it would hurt: /assets/* for a year, and /, /index.html and
# /interview/* must-revalidate, the last after 39 withdrawn pages kept answering 200 from the edge on
# 13 December. So a removal that has to be true immediately - a withdrawn page, a wrong file, something a
# reader must not see - needs a _headers rule for its path in the same commit: a *.pages.dev host is not
# a zone in the account, so nothing in the dashboard can purge it, and no step in this file can make a
# deletion instant.
PUB_RUN_ID=${PUBLISH_RUN_ID:-$(date -u +%s)-$$}
export PUB_RUN_ID
if [ -f "$PUB_STATE" ]; then
  REC_RUN=$(sed -n 's/.*run=\([A-Za-z0-9-]*\).*/\1/p' "$PUB_STATE" 2>/dev/null | head -1)
  if [ -n "$REC_RUN" ] && [ "$REC_RUN" = "$PUB_RUN_ID" ]; then
    echo "== resuming this publish (run $PUB_RUN_ID): the record on disk is this run's own, written before the restart"
  else
    echo "STOPPED: a previous publish did not finish. $PUB_STATE says:" >&2
    sed 's/^/  /' "$PUB_STATE" >&2 || true
    if [ -z "$REC_RUN" ]; then
      echo "  (that record names no run id, so it belongs to a publisher older than this one and cannot be resumed)" >&2
    fi
    echo "  A record on disk is not proof that a publish is running: a finished publish that hung in" >&2
    echo "  cleanup leaves one behind. Look for this run's final PUBLISHED line in its log and check" >&2
    echo "  whether the process is still alive, write what you found to" >&2
    echo "  /downloads/.publish-state-reconcile.txt, then remove the record and publish again." >&2
    exit 1
  fi
fi
printf 'phase=started at=%s source=%s run=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${SRC:-unknown}" "$PUB_RUN_ID" > "$PUB_STATE"

# THE FILE ABOVE IS A CONVENIENCE; THE BRANCHES ARE THE RECORD. A marker in a working directory does not survive a
# sandbox reset - this session has started twice from saved files with background processes gone - and the failure
# that follows is the one this whole afternoon was about: the record disappears, the next publish finds nothing,
# concludes the last one was clean, and builds on top of an unfinished one. So the durable question is asked of the
# two branches themselves: what source commit does each one's build-id name? If they disagree, the last publish did
# not finish, whatever the file says - or does not say.
# The remote is resolved here rather than from $URL: this guard runs before the script defines that variable, and a
# publish that dies on an unbound variable is a worse failure than the one it was guarding against - which is exactly
# what happened on this guard's first run.
PUB_FETCH_OK=0
PUB_URL=$(git -C "$TREE" remote get-url origin 2>/dev/null || true)
if [ -z "$PUB_URL" ]; then
  echo "WARNING (guard): the publish remote could not be resolved, so main and cf-root were not compared. This is the GUARD failing, not the site; the publish continues." >&2
elif git -C "$TREE" fetch -q "$PUB_URL" "+refs/heads/main:refs/remotes/pubcheck/main" "+refs/heads/cf-root:refs/remotes/pubcheck/cf-root" 2>/dev/null; then
  PUB_FETCH_OK=1
else
  echo "WARNING (guard): main and cf-root could not be FETCHED from $PUB_URL, so they were not compared. That is the guard unable to reach the remote - a network or key fault - and not a fact about the branches; the publish continues." >&2
fi
# WHAT THIS GUARD READS, AND WHY IT CHANGED ON 18 DECEMBER.
# It used to read build-id.json on both branches. That file is written by scripts/write-build-id.mjs at
# BUILD time, so it is generated on the host and never committed to cf-root: `git show
# origin/cf-root:build-id.json` answered "path does not exist" on every run. The comparison was written
# as "if both sides are non-empty and they differ, stop", so an unreadable cf-root side did not refuse -
# it skipped, silently, and the guard had never once compared the two branches in the hours it sat in
# the publish path making the publish look protected.
# deploy-source.json IS committed to both branches - the publisher carries it into cf-root on every
# publish, and cf-root's own log line says so - so that is the witness, with build-id.json read first
# where it exists because it is the more specific record.
# THE RECORD IS NOT AT THE SAME PATH ON BOTH BRANCHES, and a guard that assumes one path refuses a good
# branch. main carries build-id.json and deploy-source.json at the root; cf-root carries the record at
# public/deploy-source.json, because cf-root's site root is public/. Found by reading the two trees
# after the first version of this fix, before it was published: it would have refused every publish.
read_branch_source() {
  ref=$1
  for path in build-id.json deploy-source.json public/deploy-source.json; do
    v=$(git -C "$TREE" show "$ref:$path" 2>/dev/null | python3 -c '
import json, sys
d = json.load(sys.stdin)
print((d.get("source_sha") or d.get("source") or "")[:10])' 2>/dev/null || true)
    if [ -n "$v" ]; then printf '%s' "$v"; return 0; fi
  done
  return 1
}
# HOW THE GUARD FAILED DECIDES WHAT IT DOES, not which side failed:
#   could not fetch              -> the guard is blind: say so by name and continue, because a network
#                                   blip must not stop a publish.
#   fetched, and there is no record -> the branch genuinely carries none: REFUSE. That is a fact about
#                                   the branch, and it is exactly the fact that hid this bug for hours.
if [ "$PUB_FETCH_OK" = "1" ]; then
  MAIN_SRC=$(read_branch_source refs/remotes/pubcheck/main || true)
  CF_SRC=$(read_branch_source refs/remotes/pubcheck/cf-root || true)
  if [ -z "$MAIN_SRC" ] || [ -z "$CF_SRC" ]; then
    echo "STOPPED: a branch carries no record of the source it was built from, so main and cf-root cannot be compared." >&2
    [ -z "$MAIN_SRC" ] && echo "  main:    none of build-id.json, deploy-source.json or public/deploy-source.json on refs/remotes/pubcheck/main names a source" >&2
    [ -z "$CF_SRC" ] && echo "  cf-root: none of build-id.json, deploy-source.json or public/deploy-source.json on refs/remotes/pubcheck/cf-root names a source" >&2
    echo "  Absence is not agreement: the branches were fetched and this is what they carry. Reconcile the branch that is missing its record, then publish." >&2
    exit 1
  elif [ "$MAIN_SRC" != "$CF_SRC" ]; then
    # A GAP THIS RUN SUPERSEDES IS NOT SOMEBODY ELSE'S DEAD PUBLISH. The assets phase pushes to main
    # before the cf-root phase runs, so any restart between them leaves main one source ahead. If the
    # run now publishing carries a source that DESCENDS from the one main names, it will move both
    # branches past the gap and close it - refusing it blocks the only run that can. What must still
    # refuse is the other direction: main naming a source this run does not carry, because then this
    # run would publish over work it never saw.
    DIST_SRC=$(python3 -c 'import json,sys
try:
    print(json.load(open(sys.argv[1])).get("source_sha",""))
except Exception:
    print("")' "$DIST/build-id.json" 2>/dev/null || true)
    # The ancestry question is about SOURCE commits, and neither main nor the deploy tree contains
    # source's history: main carries built-tree commits that NAME a source sha in deploy-source.json.
    # Asking the deploy tree made every one of these comparisons fail, which read as "does not
    # descend" for a run carrying exactly the source main named (03:48, main be488cd385 against
    # itself). Ask the tree that holds source's history.
    if [ -n "$DIST_SRC" ] && { git -C "$SRC_TREE" merge-base --is-ancestor "$MAIN_SRC" "$DIST_SRC" 2>/dev/null \
         || { git -C "$SRC_TREE" fetch -q origin source >/dev/null 2>&1; git -C "$SRC_TREE" merge-base --is-ancestor "$MAIN_SRC" "$DIST_SRC" 2>/dev/null; }; }; then
      echo "== two-branch guard: main names $MAIN_SRC and cf-root $CF_SRC; this run publishes $DIST_SRC, which descends from main's"
      echo "   so this run supersedes the gap on both branches and closes it; continuing"
    else
      echo "STOPPED: main and cf-root disagree about the source they carry - main $MAIN_SRC, cf-root $CF_SRC, and this publish carries ${DIST_SRC:-an unnamed source}, which does not descend from main's." >&2
      echo "  A previous publish reached one branch and not the other, and this run would publish over work it never saw." >&2
      exit 1
    fi
  else
    echo "== two-branch guard: main and cf-root both name source $MAIN_SRC"
  fi
fi
# The trap writes only while the record still exists: the completion block removes it, and a trap that
# recreated it on the way out would block every publish after a successful one.
trap '[ -f "$PUB_STATE" ] && printf "phase=aborted at=%s source=%s run=%s\n" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${SRC:-unknown}" "$PUB_RUN_ID" > "$PUB_STATE"' EXIT
URL=git@github.com:apdullah111/nursegulf.git

# One publish at a time. A second invocation exits with a clear line rather than racing the first:
# two writers to main is what stopped the 17:14 publish between its two pushes.
exec 9>/tmp/nursegulf-publish.lock
if ! flock -n 9; then
  echo "STOPPED: another publish holds /tmp/nursegulf-publish.lock; nothing started." >&2
  exit 1
fi
ATTEMPT=${PUBLISH_ATTEMPT:-1}

# ---- warnings that recur, counted so they cannot become furniture --------------------------------
# 17 December 2026: the publisher printed "the deploy ledger record was not written" on seventeen
# consecutive publishes and nobody acted on it. Both halves were true - the warning was honest and the
# publish really was unaffected - so the fix is not to gate the publish on a warning, which would fail
# a good publish over bookkeeping. The fix is position and persistence: the line sat in the middle of
# a long log, and a line that is printed once per run and read zero times is furniture. So every
# warning here carries a stable NAME, each run records the names it printed, and a name that has now
# fired three runs in a row is printed at the TOP of the next run's output with its count, its
# message and when it was first seen - where it cannot scroll past. Nothing in this block can stop a
# publish, change its exit status, or reach the site. A name that stops firing resets its count.
WARN_STATE=${PUBLISH_WARN_STATE:-/downloads/nightly/state/publish-warnings.json}
WARN_RUN=$(mktemp /tmp/publish-warnings.XXXXXX)
warn() { printf 'WARNING: %s\n' "$2" >&2; printf '%s\t%s\n' "$1" "$2" >> "$WARN_RUN"; }
finalize_warnings() {
  python3 - "$WARN_STATE" "$WARN_RUN" <<'PY'
import datetime, json, os, sys
state_path, run_path = sys.argv[1], sys.argv[2]
now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
try:
    old = json.load(open(state_path, encoding='utf-8'))
except Exception:
    old = {}
seen = {}
try:
    with open(run_path, encoding='utf-8', errors='replace') as fh:
        for line in fh:
            line = line.rstrip('\n')
            if not line:
                continue
            name, _, msg = line.partition('\t')
            seen[name] = msg
except FileNotFoundError:
    pass
new = {}
for name, msg in seen.items():
    prev = old.get(name) or {}
    new[name] = {
        'count': int(prev.get('count', 0)) + 1,
        'first_at': prev.get('first_at') or now,
        'last_at': now,
        'message': msg,
    }
os.makedirs(os.path.dirname(state_path), exist_ok=True)
tmp = state_path + '.tmp'
with open(tmp, 'w', encoding='utf-8') as fh:
    json.dump(new, fh, indent=1, sort_keys=True)
os.replace(tmp, state_path)
PY
}
trap 'finalize_warnings; rm -f "$WARN_RUN"' EXIT
# Read before anything else runs: what previous publishes kept printing.
if [ -f "$WARN_STATE" ]; then
  python3 - "$WARN_STATE" <<'PY'
import json, sys
try:
    st = json.load(open(sys.argv[1], encoding='utf-8'))
except Exception:
    sys.exit(0)
rows = sorted(((r.get('count', 0), n, r) for n, r in st.items() if isinstance(r, dict)), reverse=True)
for count, name, rec in rows:
    if count < 3:
        continue
    print('RECURRING WARNING: %s - printed on %d publishes in a row (first %s, last %s)'
          % (name, count, rec.get('first_at', '?'), rec.get('last_at', '?')))
    print('  it says: %s' % rec.get('message', ''))
    print('  it comes from the publisher, and a warning that reaches this line three runs running is a')
    print('  thing to fix or to delete, not to print again. Nothing is gated on it.')
PY
fi

# A rejected push means main moved under the publish. Rebase and restart the whole script rather
# than retrying the push alone: a rebase changes the tree the gates just approved, so the build and
# every check have to run again on what will actually be pushed. Three attempts, then stop loudly.
push_main() {
  what=$1
  # THE TIP CHECK, AND WHY IT EXISTS (24 December 2026). Everything above compares this tree against
  # MAIN_SHA - the tip read when the carry began. Between that read and this push, main can move: on
  # 24 December a lane rebuilt twice in nine minutes while a publish was in flight, so a carry that was
  # correct when it was computed was stale when it was pushed. What caught it was the push itself being
  # rejected, which threw the whole run away and printed "the assets push was rejected on attempt 1 of 3"
  # - a line that reads as a push problem rather than as main having moved, and cost seven minutes.
  # So the tip is re-read here, immediately before the push, and a moved main is refused by name. The
  # rejection path below STAYS: a push can be rejected for reasons other than main moving, and rebuilding
  # from scratch is still the right answer then. This pre-empts it, it does not replace it.
  if ! git fetch -q "$URL" main; then
    echo "STOPPED: could not re-read main before the $what push, so whether main moved cannot be answered. Nothing pushed." >&2
    return 1
  fi
  now_tip=$(git rev-parse FETCH_HEAD 2>/dev/null)
  # WHAT THIS COMPARES AGAINST, AND THE BUG THE FIRST CONTROL CAUGHT (24 December 2026). The first
  # version compared the tip with MAIN_SHA - the tip read before the carry - at every push. On a
  # two-phase publish that is wrong by construction: the assets push moves main itself, so the pages
  # push then found main "moved" and refused, turning every publish into a half-publish with the
  # assets up and the HTML held back. That is exactly what the control produced on its first run.
  # EXPECT_TIP exists for that: it starts as MAIN_SHA and becomes this run's own tip after each
  # successful push, so the question asked at every push is "has anyone OTHER than this publish moved
  # main", which is the question that matters.
  EXPECT_TIP=${EXPECT_TIP:-${MAIN_SHA:-}}
  if [ -n "$EXPECT_TIP" ] && [ -n "$now_tip" ] && [ "$now_tip" != "$EXPECT_TIP" ]; then
    # THE RECONCILIATION (25 December 2026), AND THE THREE CONDITIONS IT HOLDS ITSELF TO.
    # The refusal below is right about what it says and wrong about how often it says it: on 25 December
    # it fired five times in one afternoon, four of them because a collector wrote two files under
    # state/liveness/ while the publish was between its assets push and its pages push. Those files are
    # not in the deploy tree at all, so the tree was NOT "a generation behind them" - the sentence was
    # describing a defect that did not exist, and the publish stopped for it.
    # So the fresh read is examined before refusing. It is reconciled ONLY when all three hold:
    #   1. at most once per run - CARRY_RETRY is set by the first reconciliation and never cleared;
    #   2. every path that moved is either ABSENT from this tree (main-only bookkeeping the tree cannot
    #      be behind) or a BUILD INPUT this publisher already carries, in which case it is re-carried
    #      from the fresh read here rather than pushed stale;
    #   3. the fresh read is what gets pushed - EXPECT_TIP moves to it, so the push that follows is
    #      checked against the tip this decision was made on.
    # Anything else - a path this tree holds that is not a build input, an unreadable list, a second
    # move - refuses exactly as before, and says which condition failed. A merge is still a person's
    # decision; this is not a merge, it is a re-read.
    moved=$(git diff --name-only "$EXPECT_TIP" "$now_tip" 2>/dev/null)
    reconcile=1
    refresh=""
    why=""
    if [ "${CARRY_RETRY:-0}" -ne 0 ]; then
      reconcile=0; why="this run has already reconciled once, and once is the limit"
    elif [ -z "$moved" ]; then
      reconcile=0; why="the tips differ but no path does, so there is nothing to judge"
    fi
    if [ "$reconcile" -eq 1 ]; then
      carry_list=$(python3 -c 'import json;d=json.load(open("deploy/build-inputs.json"));print("\n".join(e["path"] for e in d.get("carry",[])))' 2>/dev/null)
      if [ -z "$carry_list" ]; then
        reconcile=0; why="deploy/build-inputs.json could not be read, so what this publisher carries is unknown"
      fi
    fi
    if [ "$reconcile" -eq 1 ]; then
      while IFS= read -r p; do
        [ -n "$p" ] || continue
        if git cat-file -e "HEAD:$p" 2>/dev/null; then
          if printf '%s\n' "$carry_list" | grep -Fxq "$p"; then
            refresh="${refresh}${p}"$'\n'
          else
            reconcile=0; why="$p is in this tree and is not a build input the publisher re-carries"
            break
          fi
        fi
      done <<RECONCILE_PATHS
$moved
RECONCILE_PATHS
    fi
    if [ "$reconcile" -eq 1 ] && [ -n "$refresh" ]; then
      while IFS= read -r p; do
        [ -n "$p" ] || continue
        git checkout "$now_tip" -- "$p" 2>/dev/null || { reconcile=0; why="could not re-carry $p from the fresh read"; break; }
      done <<RECONCILE_CARRY
$refresh
RECONCILE_CARRY
    fi
    if [ "$reconcile" -eq 1 ]; then
      CARRY_RETRY=1
      EXPECT_TIP=$now_tip
      echo "== main moved between the check and the $what push, and the fresh read shows this tree is not behind it:" >&2
      printf '%s\n' "$moved" | head -25 | sed 's/^/  /' >&2
      if [ -n "$refresh" ]; then printf '%s\n' "$refresh" | sed 's/^/  re-carried from the fresh read: /' >&2; fi
      echo "  Continuing against the fresh tip. One reconciliation per run." >&2
    else
      echo "STOPPED: main moved between the check and the $what push: ${EXPECT_TIP:0:9} -> ${now_tip:0:9}. These paths changed on main after this build read it, so the tree is a generation behind them:" >&2
      printf '%s\n' "$moved" | head -25 | sed 's/^/  /' >&2
      echo "  Nothing pushed. Rebuild from the current main and publish again." >&2
      echo "  Not reconciled: $why" >&2
      return 1
    fi
  fi
  if git push "$URL" HEAD:main; then EXPECT_TIP=$(git rev-parse HEAD); return 0; fi
  if [ "$ATTEMPT" -ge 3 ]; then
    echo "STOPPED: the $what push was rejected on attempt $ATTEMPT of 3 and main keeps moving." >&2
    git log --oneline -3 >&2
    return 1
  fi
  echo "== the $what push was rejected; attempt $ATTEMPT of 3. Rebasing on origin/main and restarting so the gates re-run." >&2
  git fetch -q "$URL" main || { echo "STOPPED: could not fetch main after a rejected $what push." >&2; return 1; }
  # THE RETRY HAS TO WORK FROM THE STATE IT FIRES IN. An assets push is rejected after the pages phase
  # has already written files into this tree, so a bare rebase refuses with "You have unstaged changes"
  # and the retry stops on a state its own failure created. On 23 December that cost a publish a whole
  # attempt and needed a hand reconcile to clear. Discarding those files here loses nothing: the
  # restarted run rewrites the pages from the tree it rebuilds.
  git reset -q 2>/dev/null || true
  git checkout -- . 2>/dev/null || true
  if [ -n "$(git status --porcelain 2>/dev/null | grep -v '^??')" ]; then
    echo "STOPPED: the deploy tree still has tracked changes after the reset, so the retry cannot rebase it. Nothing pushed." >&2
    git status --porcelain | grep -v '^??' | head -5 >&2
    return 1
  fi
  git rebase FETCH_HEAD || { echo "STOPPED: could not rebase the deploy tree onto main; nothing pushed." >&2; return 1; }
  exec 9>&-
  # The run id is what lets the restarted process recognise its own record and resume instead of
  # refusing itself. Without it this exec was a dead end for any publish whose push was rejected.
  PUBLISH_RUN_ID=$PUB_RUN_ID PUBLISH_ATTEMPT=$((ATTEMPT + 1)) exec bash "$0" "$DIST" "$TREE" "$MSG"
  return 1
}
SITE=https://apdullah111.github.io/nursegulf
POLL_TRIES=${POLL_TRIES:-60}
POLL_WAIT=${POLL_WAIT:-5}
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"

# Every publish names the source commit it was built from, and that name is a claim a reader can
# check. A publish whose message omits it leaves provenance unbound, and nothing downstream says so:
# the check goes quiet and looks healthy. So the message must END with "(source <sha>)". The assets
# companion commit is this same message with " (assets)" appended, so it carries the name too.
if ! printf '%s' "$MSG" | grep -Eq '\(source [0-9a-f]{7,40}\)[[:space:]]*$'; then
  echo "STOPPED: the commit message does not end with the source commit it was built from." >&2
  echo "         Write it as '<what changed> (source <sha>)', e.g. '... (source 74f7d884)'." >&2
  echo "         Nothing fetched, nothing committed, nothing pushed." >&2
  exit 1
fi

# Nothing publishes unless CI says the source it was built from is green.
#
# The deploy pushes straight to main, and GitHub Pages deploys from main, so the "build and smoke"
# job on the source branch gates nothing on its own: a commit whose build:site fails can still reach
# a reader, and did on 9 December. The gate belongs where the publish happens, and it fails closed.
# A run that has not appeared yet, a conclusion that is anything but success, an API that will not
# answer, and a wait that runs out all stop the publish rather than pass it. "No answer yet" is not
# a pass; that is the same defect as a check that cannot fail, in a new place.
SRC=$(printf '%s' "$MSG" | sed -n 's/.*(source \([0-9a-f]\{7,40\}\))[[:space:]]*$/\1/p')
if [ -z "$SRC" ]; then
  echo "STOPPED: could not read the source sha out of the message. Nothing committed, nothing pushed." >&2
  exit 1
fi
# The head_sha query parameter only matches a full 40-character sha, and a publish names the short
# one, so the list is filtered on the branch and matched on the prefix here. A query that silently
# returns nothing because the sha was short is the same "no answer reads as a pass" defect.
API="https://api.github.com/repos/apdullah111/nursegulf/actions/runs?branch=source&per_page=100"
CI_TRIES=${CI_TRIES:-13}
CI_SECS=${CI_SECS:-45}

# Pre-flight. An unauthenticated caller gets 60 Actions requests an hour, and a spent allowance
# answers 403. Reading the allowance first and waiting out the reset is honest; spending forty
# attempts against a 403 is not, because every one of them reads as "no run yet" and sends whoever
# looks at the log hunting a broken build that does not exist. A token would raise the ceiling to
# 5,000 an hour and is the better fix when one is available.
rl=$(curl -sS --max-time 20 -H 'Accept: application/vnd.github+json' \
      https://api.github.com/rate_limit 2>/dev/null | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    print("")
    raise SystemExit
c = d.get("resources", {}).get("core", {})
print("%s %s" % (c.get("remaining", ""), c.get("reset", "")))
' 2>/dev/null)
rl_remaining=${rl%% *}
rl_reset=${rl##* }
if [ -n "$rl_remaining" ] && [ "$rl_remaining" = "0" ]; then
  rl_wait=$(( ${rl_reset:-0} - $(date +%s) + 5 ))
  [ "$rl_wait" -lt 5 ] && rl_wait=5
  echo "== ci gate: the anonymous Actions allowance is spent (0 of 60 left); waiting ${rl_wait}s for the reset at $(date -d @${rl_reset:-0} '+%H:%M:%S' 2>/dev/null)"
  sleep "$rl_wait"
fi

ci_conclusion=""
# The publish audit that gates this deploy runs from /downloads/block, a checkout that is NOT this
# tree and is not refreshed with it. On 16 December that copy was eight days old (8 December, branch
# gate-on-splash), so every audit rule added to source since then had never gated a single publish.
# Until the block is reconciled with source this WARNS rather than refuses: a refusal today would
# block every publish on a copy that is stale in the other direction too. Once the block is refreshed
# and proved on a real tree, flip this to a refusal. A warning that names both hashes and the date is
# enough to stop it recurring silently.
# The dist must say which commit it was built from, and it must be the commit being stamped.
# On 16 December the publisher shipped an existing dist - its own log said "a publish that does not
# rebuild ships this build's files" - so a dist built at 10:42 from 7daaf78599 was published labelled
# 009cd847bb. The SnleExam chunk in it was the old one, at the same 25,163 bytes, and every "this fix
# is live" claim that day was unproven. A missing build id is a rebuild, never a pass.
BUILD_ID="$DIST/build-id.json"
if [ ! -f "$BUILD_ID" ]; then
  echo "STOPPED: $BUILD_ID is missing, so this dist cannot say which commit it was built from. Run /downloads/build.sh first; a publish does not rebuild by default and an absent id is not agreement." >&2
  exit 1
fi
dist_sha=$(jq -r '.source_sha // ""' "$BUILD_ID" 2>/dev/null)
dist_at=$(jq -r '.built_at // ""' "$BUILD_ID" 2>/dev/null)
echo "== dist built from ${dist_sha:-nothing} at ${dist_at:-unknown}; stamping ${SRC:-nothing}"
if [ "$dist_sha" != "$SRC" ]; then
  echo "STOPPED: the dist was built from ${dist_sha:-nothing} but this publish stamps ${SRC:-nothing}. Rebuild with /downloads/build.sh; shipping a dist older than its stamp publishes older code under a newer name." >&2
  exit 1
fi

BLOCK_AUDIT=/downloads/block/scripts/audit-served.mjs
TREE_AUDIT=""
for candidate in "$(dirname "$DIST")/scripts/audit-served.mjs" "$TREE/deploy/pipeline/audit-served.mjs" "$TREE/scripts/audit-served.mjs"; do
  [ -f "$candidate" ] && { TREE_AUDIT=$candidate; break; }
done
if [ ! -f "$BLOCK_AUDIT" ]; then
  echo "WARN the publish audit the gate runs is missing: $BLOCK_AUDIT does not exist, so nothing checked the served tree"
elif [ -z "$TREE_AUDIT" ]; then
  echo "WARN cannot compare the publish audit: no audit-served.mjs in $TREE at deploy/pipeline/ or scripts/, so there is nothing to compare the gate's copy against"
else
  block_sha=$(sha256sum "$BLOCK_AUDIT" | cut -d' ' -f1)
  tree_sha=$(sha256sum "$TREE_AUDIT" | cut -d' ' -f1)
  if [ "$block_sha" != "$tree_sha" ]; then
    echo "WARN the audit that gates this publish is not the copy in the tree being deployed:"
    echo "       $BLOCK_AUDIT ${block_sha:0:12} dated $(date -r "$BLOCK_AUDIT" -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null)"
    echo "       $TREE_AUDIT ${tree_sha:0:12}"
    echo "     Rules added to the tree since that block copy was taken do not gate this publish."
  fi
fi

for i in $(seq 1 "$CI_TRIES"); do
  code=$(curl -sS --max-time 20 -H 'Accept: application/vnd.github+json' \
           -o /tmp/ci-body.$$ -D /tmp/ci-head.$$ -w '%{http_code}' "$API" 2>/dev/null)
  body=$(cat /tmp/ci-body.$$ 2>/dev/null)
  if [ "$code" = "403" ] || [ "$code" = "429" ]; then
    rl_left=$(grep -i '^x-ratelimit-remaining:' /tmp/ci-head.$$ | tr -d '\r' | awk '{print $2}')
    rl_at=$(grep -i '^x-ratelimit-reset:' /tmp/ci-head.$$ | tr -d '\r' | awk '{print $2}')
    echo "STOPPED: the Actions API answered $code, so the gate has no trustworthy answer." >&2
    echo "         rate limit: ${rl_left:-unknown} left, reset at $(date -d @${rl_at:-0} '+%H:%M:%S' 2>/dev/null || echo unknown)." >&2
    echo "         Nothing committed, nothing pushed. Publish again after the reset." >&2
    rm -f /tmp/ci-body.$$ /tmp/ci-head.$$
    exit 1
  fi
  if [ -n "$body" ] && [ "$code" = "200" ]; then
    ci_conclusion=$(printf '%s' "$body" | python3 -c '
import json, sys
sha = sys.argv[1]
try:
    d = json.load(sys.stdin)
except Exception:
    print("")
    raise SystemExit
runs = [r for r in d.get("workflow_runs", [])
        if r.get("name") == "build and smoke" and str(r.get("head_sha", "")).startswith(sha)]
done = [r for r in runs if r.get("status") == "completed"]
if done:
    print(done[0].get("conclusion") or "null")
' "$SRC" 2>/dev/null)
    case "$ci_conclusion" in
      success)
        echo "== ci gate: build and smoke on $SRC is success"
        break
        ;;
      "")
        rl_now=$(grep -i '^x-ratelimit-remaining:' /tmp/ci-head.$$ 2>/dev/null | tr -d '\r' | awk '{print $2}')
        echo "  ci gate: waiting for a completed build and smoke run on $SRC ($i/$CI_TRIES, allowance ${rl_now:-?}/60 left)"
        ;;
      *)
        echo "STOPPED: CI for source $SRC concluded '$ci_conclusion', not success." >&2
        echo "         Nothing committed, nothing pushed. Fix the build, push, then publish again." >&2
        exit 1
        ;;
    esac
  else
    echo "  ci gate: no usable answer from the Actions API (http ${code:-none}, $i/$CI_TRIES, allowance ${rl_now:-?}/60 left)"
  fi
  sleep "$CI_SECS"
done
rm -f /tmp/ci-body.$$ /tmp/ci-head.$$
# 17 December: a green run on a sha whose TREE is identical to this build's says everything a run on
# this sha would say, because smoke tests a tree and the commit hash is only a name for it. This is
# needed because a push made with a workflow's own GITHUB_TOKEN creates no workflow run at all, so
# every bot-carried commit on source is born with no smoke run: a711f7910 had zero runs on the API on
# 17 December, which made its publish impossible rather than merely unproven. Tree identity, not
# descendant-ness: a descendant with a different tree has different build input and its run says
# nothing about this one.
if [ "$ci_conclusion" != "success" ]; then
  SRCGIT=$(cd "$(dirname "$DIST")" && pwd)
  green=$(curl -sS --max-time 20 -H 'Accept: application/vnd.github+json' "$API" 2>/dev/null | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    raise SystemExit
for r in d.get("workflow_runs", []):
    if (r.get("name") == "build and smoke" and r.get("status") == "completed"
            and r.get("conclusion") == "success"):
        print(r.get("head_sha", ""))
' 2>/dev/null | sort -u | head -20)
  if [ -n "$green" ]; then
    # WHY THIS IS A BUILD-INPUT COMPARISON AND NOT A TREE COMPARISON. Until 17 December this escape asked
    # whether a green run's TREE was identical to this tip's tree, and it could never answer yes for a tip
    # whose only change was a file the build does not read. The a11y sweep commits a11y/*.json and pushes
    # with the workflow's own GITHUB_TOKEN, and A PUSH MADE WITH A WORKFLOW'S OWN GITHUB_TOKEN CREATES NO
    # WORKFLOW RUNS - so every such tip is born untested, its tree differs from the last green commit by
    # exactly those files, and the publish was impossible rather than merely unproven. That is the shape
    # of a gate that can never open, and a gate that can never open is the one somebody eventually
    # bypasses. So the question is the one that matters: does this tip differ from a tested commit in
    # anything the build READS? The classifier is scripts/ownership.mjs (the roles reconcile-orphans.py
    # already trusts) plus the bundle-input prefixes, so the authority is the ownership rule and not a
    # list invented here. It fails CLOSED: no classifier, no escape.
    OWNED=$(node "$SRCGIT/scripts/ownership.mjs" --paths protect-plain 2>/dev/null; node "$SRCGIT/scripts/ownership.mjs" --paths 'carry!' 2>/dev/null)
    if [ ! -f "$SRCGIT/scripts/ownership.mjs" ] || [ -z "$OWNED" ]; then
      echo "STOPPED: the ownership rule that says which paths the build reads is unavailable or answered nothing, so this gate cannot tell a tested tree from an untested one." >&2
      echo "         A gate that opens when its classifier breaks is worse than one that blocks. Nothing committed, nothing pushed." >&2
      exit 1
    fi
    echo "== ci gate: no run on $SRC itself; looking for a green run whose diff from this tip touches no build input"
    for cand in $green; do
      [ "$cand" = "$SRC" ] && continue
      git -C "$SRCGIT" cat-file -e "${cand}^{commit}" 2>/dev/null \
        || git -C "$SRCGIT" fetch -q --no-tags origin "$cand" 2>/dev/null \
        || { echo "  ci gate: green run on ${cand:0:10} is not in this clone and would not fetch"; continue; }
      verdict=$(python3 - "$SRCGIT" "$cand" "$SRC" "$OWNED" <<'CLASSIFY' 2>/dev/null
import subprocess, sys
repo, cand, src, owned_blob = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
owned = {l.strip() for l in owned_blob.splitlines() if l.strip()}
BUNDLE_INPUTS = ('src/', 'public/', 'bank-input/', 'scripts/', 'forms/', 'documents/', 'jobs/',
                 'courses/', 'scholarships/', 'events/', 'cv/', 'index.html', 'package.json',
                 'package-lock.json', 'vite.config', 'postcss.config', 'tsconfig')
def is_input(p):
    if p in owned:
        return True
    return any(p == b or p.startswith(b) for b in BUNDLE_INPUTS)
out = subprocess.run(['git', '-C', repo, 'diff', '--name-only', cand, src], capture_output=True, text=True)
if out.returncode != 0:
    print('ERROR')
    raise SystemExit
paths = [p for p in out.stdout.splitlines() if p.strip()]
if not paths:
    print('IDENTICAL')
    raise SystemExit
inputs = [p for p in paths if is_input(p)]
if inputs:
    print('REJECT ' + ' '.join(inputs[:6]))
    raise SystemExit
print('ACCEPT ' + ' '.join(paths[:8]) + (' ...' if len(paths) > 8 else ''))
CLASSIFY
)
      case "$verdict" in
        IDENTICAL)
          echo "== ci gate: build and smoke on $cand is success and its tree is identical to this one - the tree was tested"
          ci_conclusion=success; break ;;
        ACCEPT*)
          echo "== ci gate: build and smoke on $cand is success, and its diff from $SRC touches no build input - the build input was tested"
          echo "     differing paths: ${verdict#ACCEPT }"
          echo "     none of them is a build input, per scripts/ownership.mjs (protect-plain, carry!) and the bundle-input prefixes"
          ci_conclusion=success; break ;;
        REJECT*)
          echo "  ci gate: green run on ${cand:0:10} differs in build inputs: ${verdict#REJECT }" ;;
        *)
          echo "  ci gate: could not compare ${cand:0:10} with $SRC (${verdict:-no answer})" ;;
      esac
    done
  fi
fi
if [ "$ci_conclusion" != "success" ]; then
  SRCGIT=$(cd "$(dirname "$DIST")" && pwd)
  built_tree=$(git -C "$SRCGIT" rev-parse "${SRC}^{tree}" 2>/dev/null || true)
  green=$(curl -sS --max-time 20 -H 'Accept: application/vnd.github+json' "$API" 2>/dev/null | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    raise SystemExit
for r in d.get("workflow_runs", []):
    if (r.get("name") == "build and smoke" and r.get("status") == "completed"
            and r.get("conclusion") == "success"):
        print(r.get("head_sha", ""))
' 2>/dev/null | sort -u | head -20)
  if [ -n "$built_tree" ] && [ -n "$green" ]; then
    echo "== ci gate: no run on $SRC itself; looking for a green run on an identical tree ${built_tree:0:12}"
    for cand in $green; do
      [ "$cand" = "$SRC" ] && continue
      git -C "$SRCGIT" cat-file -e "${cand}^{commit}" 2>/dev/null \
        || git -C "$SRCGIT" fetch -q --no-tags origin "$cand" 2>/dev/null \
        || { echo "  ci gate: green run on ${cand:0:10} is not in this clone and would not fetch"; continue; }
      cand_tree=$(git -C "$SRCGIT" rev-parse "${cand}^{tree}" 2>/dev/null || true)
      if [ "$cand_tree" = "$built_tree" ]; then
        echo "== ci gate: build and smoke on $cand is success and its tree is $built_tree, identical to this build - the tree was tested"
        ci_conclusion=success
        break
      fi
    done
  fi
fi
if [ "$ci_conclusion" != "success" ]; then
  echo "STOPPED: no completed successful build and smoke run for source $SRC after $((CI_TRIES * CI_SECS))s." >&2
  echo "         An unanswered gate is not a pass. Nothing committed, nothing pushed." >&2
  exit 1
fi

# The tree is a checkout of main, and main is not written only by this script: the forms and documents
# collectors commit their own output there on a schedule, straight to main, without touching source.
# A tree that has fallen behind still builds and still commits, and then the push is rejected - a green
# build that published nothing, with every status line looking successful until the last one. So fetch
# first and take the fast-forward while the tree is still clean, before rsync writes the build over it.
# When the histories have diverged the only ways past are a merge or a force, and neither belongs to a
# deploy: refuse, say why, and leave the tree exactly as it was.
(
  cd "$TREE" || exit 1
  # 17 December: scripts the SOURCE tree authors and main RUNS arrive here by copy, not by somebody
  # having edited this tree. Before this, scripts/liveness_stamp.py lived only as a working-tree edit in
  # the deploy tree: a git reset --hard would have reverted it, and phase one's `git add -A` would have
  # committed it to main with no record of why. One list drives both the copy and the check, so the two
  # cannot drift. Adding a path here is the whole change, and the reason on the line is the only record
  # of a decision that is otherwise invisible in a diff of identical-looking script paths.
  #
  # NOT a directory copy, and that was measured rather than assumed: source's scripts/ holds 187 files
  # and main's holds 15. Copying the directory would add 172 source-only files to main, including the
  # build's own checkers that nothing on main runs, and would revert scripts/events_recheck.py, where
  # MAIN is ahead and is the copy feeds-refresh.yml actually executes. Both facts are recorded here
  # because the next person to want a file carried will look at this list.
  # Files the deploy tree takes from source rather than from main, because source is where they are
  # AUTHORED. Each one is copied after the fast-forward, asserted against origin/source, and committed
  # only if it differs. Two entries, two reasons, one mechanism:
  #   liveness_stamp.py - the --dispatch flag and the field it writes; source authors it, main runs it
  #   forms/build.py    - a BUILD PROGRAM, not collector output. The forms collector runs main's copy
  #                       (forms-recheck.yml: ref: main, python3 forms/build.py all), so main used to be
  #                       the only copy and the program could not be changed except by hand. Authorship
  #                       is source; execution stays main, by this route.
  # THE PATTERN: a file that is AUTHORED on source, CONSUMED on main, and ABSENT from the build
  # output travels to main by this list and by nothing else. rsync lays only the dist over the
  # deploy tree, so a file the build does not emit cannot arrive there any other way, and phase
  # one only commits what changed in the tree. Three files in, this is the rule, not a special
  # case: if a path is not in dist and main must have source's bytes, add it here.
  #   liveness_stamp.py            - the --dispatch flag and the field it writes
  #   forms/build.py               - a BUILD PROGRAM; the forms collector runs main's copy
  #   forms/RUNBOOK.md             - prose a reader opens on main; absent from dist
  #   scripts/dispatch-forms-floor.sh - the floor script that RUNS on main; absent from dist
  #   scripts/mirror-copies.json   - the PIN FILE. Authored on source, read on main by the gate in
  #                       build:site, and absent from dist, so before this entry main's copy could only
  #                       change by a commit made on main itself. That is the circle main ruled on at
  #                       08:55 on 24 December: a pin change made only on source could never reach
  #                       main, and the build refused the very publish that would have closed the gap.
  #                       Carried under three conditions, all of which this mechanism already meets:
  #                       (1) byte-identical from origin/source, never regenerated or edited here, and
  #                           refused when the exact bytes cannot be read - the two guards above do it;
  #                       (2) the gate runs BEFORE the carry: check-mirror-copies.mjs is the first step
  #                           of build:site and compares main's pin with the pin at the commit main's
  #                           own build-id names, against main as it stands, before this publish writes
  #                           anything - so a hand edit on main is refused rather than overwritten;
  #                       (3) proved with the hand-edited-pin control before it is trusted.
  CARRIED_SCRIPTS="scripts/liveness_stamp.py forms/build.py forms/RUNBOOK.md scripts/dispatch-forms-floor.sh scripts/mirror-copies.json"
  SRC_TREE=$(cd "$(dirname "$DIST")" && pwd)
  # AN EXPLICIT REFSPEC, because `git fetch <url> source` updates FETCH_HEAD and nothing else -
  # origin/source stays at whatever the tree last fetched, and the copy below reads origin/source.
  # On 17 December that shipped a stale forms/build.py: the fix was pushed at 14:01:37, the publish
  # at 14:04 copied the previous version (591b11c8 instead of 5b93cbe9) and the assertion passed,
  # because it compares the copied bytes with the same stale ref. The copy and its check agreed on
  # an old file, which is the shape of every silent carry failure.
  if ! git -C "$SRC_TREE" fetch -q "$URL" "+refs/heads/source:refs/remotes/origin/source"; then
    echo "STOPPED: could not fetch source to carry $CARRIED_SCRIPTS; nothing committed, nothing pushed." >&2
    exit 1
  fi
  # A hand edit to a carried file must not be able to block the fast-forward below, and it must not be
  # the thing that reaches main. Discard it here; the copy at the end of this block replaces it with
  # origin/source's bytes, which is the only copy that should ever land.
  # HEAD, not the index: `git checkout -- <path>` restores the INDEX copy, so a hand edit that was
  # `git add`ed survives it and the fast-forward below then refuses with the file named. Measured on
  # the real deploy tree on 17 December: forms/build.py was staged (`M ` in status), plain
  # `git checkout -- forms/build.py` left it staged, `git checkout HEAD -- forms/build.py` cleared it.
  for p in $CARRIED_SCRIPTS; do git checkout HEAD -- "$p" 2>/dev/null || true; done
  git fetch -q "$URL" main || { echo "STOPPED: could not fetch main. Nothing committed, nothing pushed." >&2; exit 1; }
  behind=$(git rev-list --count HEAD..FETCH_HEAD 2>/dev/null || echo 0)
  ahead=$(git rev-list --count FETCH_HEAD..HEAD 2>/dev/null || echo 0)
  # WHAT "RECONCILE THE TREE" MEANS, so the next run does not have to guess (decided 24 December 2026).
  # The commit that puts this tree ahead is this publisher's own un-pushed output: machine-generated,
  # reproducible from the dist by running again, and never seen by anyone else. Setting it aside is
  # reconciliation, not a decision about a person's work - tag it so nothing is lost, reset the tree to
  # origin/main, run again. That is allowed.
  # What stays a person's decision: PUSHING that commit, MERGING it, or rewriting anything already on a
  # remote. The guard below is about those, and about a divergence a human caused. If the ahead commit
  # is not this publisher's output - it has an author other than this script, or it touches files the
  # dist does not produce - stop and report instead; do not reset over someone's work.
  if [ "$behind" -gt 0 ] && [ "$ahead" -gt 0 ]; then
    echo "STOPPED: the deploy tree has diverged from origin/main ($behind behind, $ahead ahead)." >&2
    echo "         Refusing to publish: a merge or a force is a person's decision, not a deploy's." >&2
    echo "         Nothing committed, nothing pushed. Reconcile the tree, then run again." >&2
    exit 1
  fi
  if [ "$behind" -gt 0 ]; then
    if ! git merge --ff-only -q FETCH_HEAD; then
      echo "STOPPED: could not fast-forward the deploy tree to origin/main. Nothing committed, nothing pushed." >&2
      exit 1
    fi
    echo "== deploy tree was $behind commit(s) behind main; fast-forwarded to $(git log --oneline -1)"
  fi
  # The copy, the assertion, then the commit - in that order, always. A commit before the assertion
  # gives a wrong file a commit that looks legitimate and leaves the check reporting on history rather
  # than gating a write. The commit is conditional because the copy runs every publish and the file
  # changes rarely: a bare commit would fail with "nothing to commit" on the next publish and take the
  # whole run down with it.
  for p in $CARRIED_SCRIPTS; do
    # Two different failures, named separately. On 17 December a directory that could not be written
    # made `git show > tmp` fail and this reported it as "not on origin/source", which would have sent
    # the next person to look at the source branch for a path that was there all along.
    if ! git -C "$SRC_TREE" cat-file -e "origin/source:$p" 2>/dev/null; then
      echo "STOPPED: $p is not on origin/source, so the carry has nothing to bring. Nothing committed, nothing pushed." >&2
      exit 1
    fi
    if ! git -C "$SRC_TREE" show "origin/source:$p" > "$p.carried.$$"; then
      echo "STOPPED: could not write the copy of $p out of origin/source - check the deploy tree's permissions and free space. Nothing committed, nothing pushed." >&2
      rm -f "$p.carried.$$"
      exit 1
    fi
    if ! cp "$p.carried.$$" "$p"; then
      echo "STOPPED: could not place $p in the deploy tree - check its permissions. Nothing committed, nothing pushed." >&2
      rm -f "$p.carried.$$"
      exit 1
    fi
    rm -f "$p.carried.$$"
    # This runs on EVERY publish, not only when the file changed: the publish where nobody touched it
    # is exactly the one where main has drifted. Two branches compared directly, no ledger in between.
    # WHAT THIS GUARDS: the two guards above it. If a later edit merges them or removes one, a copy
    # that fails silently lands here and this refuses - someone tidying this block in three months will
    # not know why the three were separated, and this is what turns that tidy-up into a red publish
    # instead of a silent one. No construction makes it fire while both guards are present, which is
    # the point. It also asserts the property the carry exists to establish: the tree's copy equals
    # origin/source's at this instant.
    want=$(git -C "$SRC_TREE" rev-parse "origin/source:$p" 2>/dev/null)
    got=$(git hash-object "$p")
    if [ "$want" != "$got" ]; then
      echo "STOPPED: $p in the deploy tree is $got but origin/source has $want; the carry did not land." >&2
      echo "         Nothing committed, nothing pushed." >&2
      exit 1
    fi
    echo "== carried $p from origin/source ($got)"
  done
  git add $CARRIED_SCRIPTS
  if ! git diff --cached --quiet; then
    if ! git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "scripts: carry $(echo $CARRIED_SCRIPTS | tr ' ' ',') from the source tree"; then
      echo "STOPPED: could not commit the carried scripts in the deploy tree. Nothing pushed." >&2
      exit 1
    fi
    echo "== committed the carried scripts: $(git log --oneline -1)"
  else
    echo "== carried scripts already match origin/source; nothing to commit"
  fi
  # The liveness gate, before anything is built or pushed. It reads the stamps the scheduled jobs
  # write on main, which is why it runs after the fast-forward above: a stale clone judges an old
  # state. There is no --force and no warn-only mode on purpose - a gate that can be muted gets muted.
  if ! python3 scripts/liveness_gate.py --root "$PWD"; then
    echo "STOPPED: the liveness gate refused this publish; the jobs it named have not proved they are alive. Nothing built, nothing pushed. This is the only place the gate runs, and a refusal here stops both hosts - pages.dev cannot carry a generation github.io refused." >&2
    exit 1
  fi
) || exit 1

# The answer key must not be published. On 14 December a publish shipped a dist built before
# strip-bank-exports ran and the 126 bank batch files - correct_index and explanations_wrong for
# every item - were downloadable from github.io for 46 minutes. The files were removed by hand
# twice and nearly restored twice, so the absence is asserted here, before anything is built or
# pushed, and again by the hourly surface check on the served hosts.
if ! node /downloads/pub/scripts/check-bank-batches-absent.mjs --root "$DIST" --offline >/dev/null 2>&1; then
  echo "STOPPED: the dist about to be published carries bank batch files. Run scripts/strip-bank-exports.mjs on the build first." >&2
  node /downloads/pub/scripts/check-bank-batches-absent.mjs --root "$DIST" --offline >&2 || true
  exit 1
fi
if ! node /downloads/pub/scripts/check-bank-batches-absent.mjs --root "$TREE" --offline >/dev/null 2>&1; then
  echo "STOPPED: the deploy tree already carries bank batch files; a publish must not be the thing that ships them." >&2
  node /downloads/pub/scripts/check-bank-batches-absent.mjs --root "$TREE" --offline >&2 || true
  exit 1
fi

# /forms/ is rendered on main by forms-recheck.yml and committed there; the build's copy in dist comes
# from the source tree, which that sweep never writes. So a publish that ships the build's page silently
# replaces the collector's with an older one, and the page then claims a cadence it has not kept - which
# is what pages.dev did for a day. Take main's page into dist BEFORE the rsync, because the rsync
# refuses a tree naming an asset the build does not carry, and the source tree's page names a
# stylesheet hash no build produced. Keep this build's stylesheet, the one thing in the page the build
# owns. Fails closed if either side does not name exactly one site stylesheet.
if git -C "$TREE" show HEAD:forms/index.html > /tmp/pub-forms-main.$$ 2>/dev/null && [ -f "$DIST/forms/index.html" ]; then
  if ! python3 - /tmp/pub-forms-main.$$ "$DIST/forms/index.html" "$DIST/index.html" <<'FORMS'
import re, sys
page_path, dist_path, home_path = sys.argv[1], sys.argv[2], sys.argv[3]
pat = re.compile(r'/nursegulf/assets/index-[A-Za-z0-9_-]+\.css')
page = open(page_path, encoding='utf-8').read()
# The stylesheet this build actually wrote is the one its own home page names; the page in dist is
# itself a copy of the source tree's and can name a hash no build produced.
new = pat.findall(open(home_path, encoding='utf-8').read())
old = pat.findall(page)
if len(old) != 1 or len(new) != 1:
    sys.exit('forms page: main names %d site stylesheet(s), this build names %d' % (len(old), len(new)))
if not re.search(r'<tr', page):
    sys.exit('forms page: main\'s page carries no document rows')
page = page.replace(old[0], new[0])
# THE GRAPH COMES FROM THIS BUILD'S OWN HOME PAGE, NOT FROM A SECOND COPY WRITTEN HERE. /forms/ is
# generated on main by forms/build.py, which cannot know the site graph, so it is the one content page
# with no JSON-LD: measured 21 December 2026, one block on pages.dev and none on github.io. The graph is
# read out of the page this build wrote, so there is one graph in the repository and the forms page
# carries the same one as every other page rather than a copy that can drift.
home = open(home_path, encoding='utf-8').read()
m = re.search(r'<script type="application/ld\+json">.*?</script>', home, re.S)
if not m:
    sys.exit('forms page: this build\'s home page carries no JSON-LD graph to give it')
if 'application/ld+json' not in page:
    if '</head>' not in page:
        sys.exit('forms page: the page has no </head> to put the graph in')
    page = page.replace('</head>', '  ' + m.group(0) + '\n</head>', 1)
open(page_path, 'w', encoding='utf-8').write(page)
FORMS
  then
    echo "STOPPED: could not take main's forms page into this build: see the line above" >&2
    rm -f /tmp/pub-forms-main.$$
    exit 1
  fi
  cp /tmp/pub-forms-main.$$ "$DIST/forms/index.html"
  echo "     forms/index.html: taken from main - $(grep -o 'last sweep[^<]*' "$DIST/forms/index.html" | head -1)"
  rm -f /tmp/pub-forms-main.$$
else
  echo "     forms/index.html: main has no copy or the build has none - leaving the build's in place"
fi

# /documents/ used to be stamped here from main's manifest, on the theory that the prerendered page
# could name a sweep older than the manifest served beside it. That was wrong about which value is
# the sweep: the manifest's probe_at is the EMIT clock (06:39:33 on 15 December), while the newest
# probe finished at 06:38:43, and scripts/documents-bundle.mjs already refuses an untrusted probe_at
# for exactly that reason - it uses the manifest value only when the manifest carries probe_source,
# and otherwise falls back to the newest last_probe in documents/state.json. Forcing the manifest
# value here bypassed that rule and made github.io the host that printed the wrong minute while
# pages.dev printed the right one. The page's sentence promises the newest COMPLETED sweep, so the
# bundle's own value is the one to publish, and no publish-side override belongs here.
# Verified 15 December: with the override in place github.io printed 06:39 and pages.dev 06:38.

# ---- PREFLIGHT: the live machinery must be the machinery this commit has -----------------------------
# /downloads was rolled back by a sandbox restore on 18 December. A publish then ran
# /downloads/publish-cfroot.sh at its 07:26 state while the repo copy carried a carry added at 09:55, and
# the publish reported success: the scholarships script was in the repo, was NOT in the process that
# executed, and pages.dev kept serving the older one. A warning would have scrolled past in a log that
# already said PUBLISHED. So this refuses BEFORE any work, naming the file and both hashes.
#
# The rule it enforces: the live copy of a publisher is a cache, not the source. A file that lives only
# in /downloads is reported with its hash so a change to it is at least visible in the log; a file the
# repo also has must MATCH, and if it does not, nothing is built and nothing is pushed.
# The carry is the third member: it decides which copy of a collector's file a publish commits, and on
# 23 December a copy of it that lived only in /downloads resolved a feed to the repository root while
# the host served public/, so a publish reported "already identical" over a file nobody served. A
# script that decides what a publish commits belongs in the set this preflight refuses to run stale.
for pair in "deploy/publishers/publish-cfroot.sh:/downloads/publish-cfroot.sh" \
            "deploy/publishers/deploy-publish.sh:/downloads/nightly/deploy-publish.sh" \
            "deploy/publishers/carry-collector-owned.sh:/downloads/carry-collector-owned.sh" \
            "deploy/pipeline/check-hosts-agree.sh:/downloads/nightly/check-hosts-agree.sh"; do
  repo_rel=${pair%%:*}
  live=${pair##*:}
  want=$(git -C "${SRC_TREE:-/downloads/pub}" show "HEAD:$repo_rel" 2>/dev/null | sha256sum | cut -d' ' -f1)
  got=$(sha256sum "$live" 2>/dev/null | cut -d' ' -f1)
  if [ -z "$want" ] || [ "$want" != "$got" ]; then
    echo "STOPPED: live machinery does not match this commit: $live" >&2
    echo "  repo $repo_rel  ${want:-UNREADABLE}" >&2
    echo "  live $live  ${got:-MISSING}" >&2
    echo "  install it from the repo before publishing: the live copy is a cache, not the source" >&2
    exit 1
  fi
done
for f in /downloads/nightly/check-hosts-agree.sh /downloads/nightly/deploy-rsync.sh /downloads/nightly/prune-assets.sh /downloads/nightly/deploy-excludes.txt; do
  if [ -f "$f" ]; then
    echo "preflight: live-only machinery $f sha256 $(sha256sum "$f" | cut -c1-16) (no repo copy; recorded so a change is visible)"
  fi
done

bash /downloads/nightly/deploy-rsync.sh "$DIST" "$TREE"
status=$?
if [ "$status" -ne 0 ]; then
  echo "STOPPED: deploy-rsync exited $status. Nothing committed, nothing pushed." >&2
  exit "$status"
fi

bash /downloads/nightly/prune-assets.sh "$TREE"
prune_status=$?
if [ "$prune_status" -ne 0 ]; then
  echo "STOPPED: prune-assets exited $prune_status. Nothing committed, nothing pushed." >&2
  exit "$prune_status"
fi

# ---- THE SITEMAP'S PROMISE, checked against the tree that is about to be pushed --------------------
# A withdrawn page does not stop answering: it is replaced by a TOMBSTONE that carries a noindex robots
# meta and a sentence saying the page was removed, and that file answers 200. So a status probe says an
# announced URL is fine while the page behind it tells every crawler to ignore it - the same failure as
# a 404 for a URL we asked to be indexed, and invisible to anything that reads only the code.
#
# It runs HERE, after deploy-rsync has laid the build over the tree and after reconcile-orphans has
# deleted the pages this build no longer produces, because those two steps decide what will actually be
# served; reading the dist instead would miss the reconcile entirely, and reading the tree before it
# would report a page that is about to be deleted as present. A refusal here is before the commit and
# before the push, so nothing ships.
#
# It refuses on a missing file or a tombstone and on nothing else: a page that exists but is not in this
# build is not a failure, because the sitemap is a promise about what is announced, not an inventory.
# The script comes from $SRC_TREE, the commit being deployed, so the rule cannot drift from the code
# that ships with it.
if [ ! -f "$SRC_TREE/scripts/check-sitemap-dist.mjs" ]; then
  echo "STOPPED: scripts/check-sitemap-dist.mjs is not in $SRC_TREE, so the sitemap cannot be checked. The script ships with the commit being deployed; a tree without it is not the commit this publisher expects." >&2
  exit 7
fi
# THE CONTROL, EVERY PUBLISH. This gate can stop a publish, so it proves itself first: the script
# builds a tree with one good page, one tombstone and one URL that is not there, and must refuse
# while NAMING both bad URLs. A gate nobody has watched fail is not evidence, and the check is cheap.
if ! node "$SRC_TREE/scripts/check-sitemap-dist.mjs" --self-test > /tmp/sitemap-selftest.log 2>&1; then
  cat /tmp/sitemap-selftest.log >&2
  echo "STOPPED: the sitemap gate failed its own control, so its verdict is not evidence. Nothing committed, nothing pushed." >&2
  exit 7
fi
node "$SRC_TREE/scripts/check-sitemap-dist.mjs" --dir "$TREE"
SITEMAP_RC=$?
case "$SITEMAP_RC" in
  0) : ;;
  1) echo "STOPPED: the sitemap announces a URL this tree does not serve as a page. Nothing committed, nothing pushed." >&2
     exit 7 ;;
  *) echo "WARNING: the sitemap check could not run (exit $SITEMAP_RC). The publish continues; this is the GATE failing, not the site." >&2 ;;
esac

# ---- THE HOME PAGE'S CARDS: every one navigates, or is gated on purpose and says so -------------------
# The account gate is a capture-phase click listener over the whole document that decides with two selector lists, so a
# NEW card inherits the registration wall by default and nothing tells anyone - which is how two public, crawlable,
# sitemap-listed pages came to open "Create your account" when a student tapped their cards. The check reads the home
# page in the tree being pushed and requires every card to be either marked [data-browse] or named in a short list of
# cards that are meant to ask. It runs HERE, on the same reconciled tree, for the same reason the sitemap check does:
# a test that exists but is not wired protects nothing, and a card added next month is only caught if the gate that
# ships it looks at it.
if [ ! -f "$SRC_TREE/scripts/check-home-cards.mjs" ]; then
  echo "STOPPED: scripts/check-home-cards.mjs is not in $SRC_TREE, so the home page's cards cannot be checked." >&2
  exit 8
fi
node "$SRC_TREE/scripts/check-home-cards.mjs" --dir "$TREE"
CARDS_RC=$?
case "$CARDS_RC" in
  0) : ;;
  1) echo "STOPPED: a home-page card is neither navigation nor gated on purpose. Nothing committed, nothing pushed." >&2
     exit 8 ;;
  *) echo "WARNING: the card check could not run (exit $CARDS_RC). The publish continues; this is the GATE failing, not the site." >&2 ;;
esac

# ---- THE CV INDEX: it must agree with the requirement files served beside it --------------------------
# cv/sets.json is DERIVED at build time from the cv/req-*.json in the BUILD tree, while the files a host
# serves are the collector's, carried from main. A build that reads a copy which has already moved writes
# an index that contradicts the file beside it, on the same host, and the page then mis-states the size of
# a set it offers. That is what happened on 18 December and again on 19 December, the second time because
# a build ran without the carry step (scripts/carry-before-build.py maps main's cv/req-*.json into the
# tree). The carry is a promise that somebody ran it; this is the check that the promise was kept, and it
# reads the tree that is about to be pushed, so it catches a skipped carry, a collector push that landed
# mid-build, and a file pruned after the index was written - the same rule as the two checks above.
if [ ! -f "$SRC_TREE/scripts/check-cv-index-agrees.mjs" ]; then
  echo "STOPPED: scripts/check-cv-index-agrees.mjs is not in $SRC_TREE, so the CV index cannot be checked." >&2
  exit 9
fi
node "$SRC_TREE/scripts/check-cv-index-agrees.mjs" --dir "$TREE"
CV_RC=$?
case "$CV_RC" in
  0) : ;;
  1) echo "STOPPED: the CV index disagrees with the requirement files this tree serves. Nothing committed, nothing pushed." >&2
     exit 9 ;;
  *) echo "WARNING: the CV index check could not run (exit $CV_RC). The publish continues; this is the GATE failing, not the site." >&2 ;;
esac

# ---- THE CV PROFILE'S OWN ARITHMETIC: one generation per country, or it does not ship ---------------
# cv/profile.json carried two halves written on two clocks: a header (total, described, items) from a
# crawler nobody ran, last 10 December, and a breakdown (years, specialties) rewritten by every build
# from cv/req-*.json. On 19 December it stated AE 88 adverts read over a breakdown that added to 106
# records, GB 163 over 165, SA 28 over 17 - inside one file, on one host, with every existing check
# passing, because check-profile-fields.mjs asks only that the fields exist. The build now derives both
# halves from the records (scripts/cv/derive-profile-counts.mjs), and this is the check that the file in
# the tree being pushed is that one generation and that its numbers are the ones its records produce.
#
# It runs HERE, after the rsync and the prune, on the tree about to be pushed and before any commit or
# push, so a refusal leaves the site exactly as it was. The control runs first, every publish, and it
# injects a country whose header is one generation and whose breakdown is another: if the gate cannot
# name that country and both generations, its verdict is not evidence and nothing ships.
if [ ! -f "$SRC_TREE/scripts/cv/check-profile-generations.mjs" ]; then
  echo "STOPPED: scripts/cv/check-profile-generations.mjs is not in $SRC_TREE, so the CV profile cannot be checked." >&2
  exit 10
fi
if ! node "$SRC_TREE/scripts/cv/check-profile-generations.mjs" --self-test > /tmp/profile-selftest.log 2>&1; then
  cat /tmp/profile-selftest.log >&2
  echo "STOPPED: the CV profile gate failed its own control, so its verdict is not evidence. Nothing committed, nothing pushed." >&2
  exit 10
fi
node "$SRC_TREE/scripts/cv/check-profile-generations.mjs" --dir "$TREE/cv" --feed "$TREE/jobs/index.json"
PROFILE_RC=$?
case "$PROFILE_RC" in
  0) : ;;
  1) echo "STOPPED: cv/profile.json in this tree is not one generation, or its numbers are not the ones its records produce. Nothing committed, nothing pushed." >&2
     exit 10 ;;
  *) echo "WARNING: the CV profile check could not run (exit $PROFILE_RC). The publish continues; this is the GATE failing, not the site." >&2 ;;
esac

cd "$TREE" || exit 1

# The phases below are an ordering, not a set of steps that can be run in any order: the page may
# reach main only after the chunk it names answers 200 from the live site. On 12 December a rejected
# pages push restarted this script from the top, and the restarted run carried the previous attempt's
# page commit into the assets push - so the HTML went up before its chunk was live, and phase two
# then found nothing to publish. It ended correct only because the two happened to finish in the
# right order. So the tree is unwound onto main here, before anything is committed: whatever a
# previous attempt left on the branch cannot ride along with the assets.
if ! git fetch -q "$URL" main; then
  echo "STOPPED: could not fetch main before the phases; nothing committed, nothing pushed." >&2
  exit 1
fi
if ! git diff --quiet FETCH_HEAD -- '*.html'; then
  # The HTML always differs from main's on a build that stamps its feeds, so the interesting case is
  # the branch, not the working tree: commits already sitting on it are what a previous attempt left
  # behind, and those are what used to ride along inside the assets push.
  carried=$(git rev-list --count FETCH_HEAD..HEAD 2>/dev/null || echo 0)
  if [ "$carried" != "0" ]; then
    echo "== the tree carried $carried commit(s) that are not on main (a previous attempt's); unwinding onto main so the assets commit cannot carry HTML"
  fi
fi
git reset -q --soft FETCH_HEAD || { echo "STOPPED: could not unwind the tree onto main; nothing committed." >&2; exit 1; }
git reset -q -- '*.html' || true

# What main serves now, and what this build would replace it with. Both are read here, before any
# commit, so the phases can be checked against them afterwards rather than assumed.
this_entry=$(grep -o 'assets/index-[A-Za-z0-9_-]*\.js' "$DIST/index.html" | head -1)
pre_entry=$(git show FETCH_HEAD:index.html 2>/dev/null | grep -o 'assets/index-[A-Za-z0-9_-]*\.js' | head -1)
page_change=0
if [ -n "$this_entry" ] && [ "$this_entry" != "$pre_entry" ]; then page_change=1; fi

# Collector-owned output, taken from origin/main instead of from the build.
#
# documents/ and forms/ are written by two bots that commit straight to main, and the build copies
# them out of source, which keeps its own older copy. So a publish would carry yesterday's manifests
# over today's quarantines and silently undo a bot: that is how a page came to link a file the
# collector had already withdrawn. These paths are the bots' to own. After rsync has laid the build
# down, put main's version back and say which files that rescued.
# Data only. The two generated HTML pages are NOT taken from main: the build rewrites their asset
# references to this build's entry chunk, so restoring main's copy would leave /documents/ and /forms/
# pointing at the previous bundle while every other page moved on - the page still loads, on old code,
# and the day prune-assets drops that bundle it stops loading at all.
# Collector-owned paths are declared in ONE file, deploy/ownership.txt in the source tree, and
# read here. They used to be a literal on this line, and on 13 December that literal was one group
# short: documents/ and forms/ were protected, the three feeds were not, and a publish shipped a dist
# built an hour earlier over the collector's fresher feed on main. Read, not repeated: a path is
# collector-owned everywhere or not at all.
# ONE READER. deploy/ownership.txt is the only place a direction is written down, and
# scripts/ownership.mjs is the only thing that reads it, so a direction cannot land in one publisher
# and miss another. This half needs two things from it: every protect path (what a publish may not
# commit) and, inside that set, the carry! paths - "main is the only copy, always taken, never
# compared" - which the loop below branches on. The `!` and `?` prefixes this used to strip are gone
# with the list that carried them; direction and role say the same thing in one place now.
OWNERSHIP_FILE="${OWNERSHIP_FILE:-/downloads/pub/deploy/ownership.txt}"
if [ ! -f "$OWNERSHIP_FILE" ]; then
  echo "STOPPED: $OWNERSHIP_FILE is missing, so the publish cannot tell which paths the collectors own." >&2
  exit 1
fi
BOT_PATHS=$( { ( cd /downloads/pub && node scripts/ownership.mjs --paths protect-plain);
                ( cd /downloads/pub && node scripts/ownership.mjs --paths carry! | sed 's/^/!/' ); } \
             | sed 's:/\*$:/:' | tr '\n' ' ' )
if [ -z "$BOT_PATHS" ]; then
  echo "STOPPED: $OWNERSHIP_FILE lists no protect path." >&2
  exit 1
fi
# A publish that does not rebuild ships whatever dist happens to hold, and dist holds collector-owned
# data as well as the bundle. On 13 December 2026 three workflow-only publishes shipped a dist built at
# 14:24 and wrote 14:25's courses feed over the collector's 15:33 one on main, silently. So this step
# does not restore blindly: it compares each collector-owned path, prints both stamps when they differ,
# and takes origin/main's copy. Blind restore is right when the list is right and silent when it is
# wrong; comparing is right either way, and the print is what shows a human the list drifting.
# The comparison itself lives in scripts/collector-feed-compare.py, in the source tree, so the publisher
# and the feeds carry job use one implementation and one self-test rather than two that drift. It is
# read from the same tree deploy/ownership.txt comes from. On 14 December a stamp-only comparison
# here called a 125-row courses feed and a 119-row one "identical" because both carried the same
# generated_at; the bytes are what decide that, and the stamp only decides direction.
COLLECTOR_COMPARE="${COLLECTOR_COMPARE:-/downloads/pub/scripts/collector-feed-compare.py}"
if [ ! -f "$COLLECTOR_COMPARE" ]; then
  echo "STOPPED: $COLLECTOR_COMPARE is missing, so the publish cannot compare a collector-owned file with main's." >&2
  exit 1
fi
DISTBUILD=$(stat -c %y dist/index.html 2>/dev/null | cut -c1-19); echo "== dist build: ${DISTBUILD:-unreadable} (a publish that does not rebuild ships this build's files)"
# Collector-owned files are compared against main and may only move forwards. This went through three
# shapes on 13 December and only the third is safe, so the history matters to whoever reads it next:
#   1. restore blindly from main - right when the list is right, silent when it is wrong;
#   2. newest of tree, main and cf-root - clever, and it picked an older file because a fetch inside the
#      block rewrote FETCH_HEAD and every "main" comparison was really reading cf-root;
#   3. this: capture MAIN_SHA first, compare the build's copy against main's only, take main's when it is
#      newer, keep the build's when it is newer, print both stamps either way. cf-root is not consulted.
# MAIN_SHA, not FETCH_HEAD: the cf-root fetch below rewrites FETCH_HEAD, and on 13 December that made
# every "compare against main" read cf-root instead - which is how a publish wrote a 10:54:55 manifest
# over main's 12:01:15 one while the code looked like it was protecting it.
MAIN_SHA=$(git rev-parse FETCH_HEAD)
# THE OPTION-LENGTH TELL GATE, ONCE PER PUBLISH, OVER THIS PUBLISH'S OWN BASE REF. It grades the
# items this publish is about to carry - everything that differs between the main it is publishing
# over and the source it is publishing from - and never the bank, which is deliberate: its header
# records that a bank-frame rule would refuse 1,086 of the existing 1,604 items and the first publish
# after it landed would block. Exit 0 = this batch does not repeat the shape; 1 = refused; 2 = it
# could not run. BOTH non-zero codes stop the publish: a gate that cannot run is not a gate that
# passed, and a warning that proceeds is how the 200-is-a-document defect survived for an hour.
if [ "${SKIP_TELL_GATE:-0}" = "1" ]; then
  echo "== tell gate: skipped by SKIP_TELL_GATE (diagnostic run only; the stamp will not claim it)"
  TELL_GATE_REF=""
else
  # THE BATCH A PUBLISH CARRIES IS THE DELTA SINCE THE LAST PUBLISHED SOURCE COMMIT, and that is not
  # main's tip. Measured on 17 December: main and source share no ancestor (`git merge-base main
  # source` empty, `git diff --name-only main..HEAD` 4,132 files), so grading over main graded the whole
  # bank - 2,072 items, 70.8% at rank 3 - and refused a publish that carried a handful of script
  # changes. That is the bank frame the gate's own header forbids: a margin rule pointed at the bank
  # blocks the first publish after it lands.
  # The publisher already records the last published source commit: every publish commit's subject ends
  # "(source <40-hex>)". That is the base - read from this deploy tree's own log, graded inside the
  # source tree where the commit exists. No record, no batch, no publish: an unanswered gate is not a
  # pass, and guessing a base is how a check grades something other than what is being shipped.
  # SELECT BY PROPERTY, NOT BY COUNT. Until 18 December this was `git log -40`, and on the night of
  # 17-18 December a normal run of collector carries and liveness commits pushed the newest marker to
  # position 51 of main's log, so a publish that should have gone out refused with "no published source
  # commit is recorded in the last 40 commits". The 40 was an implementation window, not the rule: the
  # rule is "the newest commit whose message carries the marker". A larger number would be the same bug
  # with a longer fuse, and would fail on a busier day. --grep matches the message, -1 takes the newest
  # such commit, and the property the gate protects is untouched: no marker anywhere in the history,
  # no base, no publish - an unanswered gate is still not a pass.
  LAST_SRC=$(git log --format=%B -E --grep='\(source [0-9a-f]{40}\)' -1 "$MAIN_SHA" 2>/dev/null | sed -n 's/.*(source \([0-9a-f]\{40\}\)).*/\1/p' | head -1)
  if [ -z "$LAST_SRC" ]; then
    echo "STOPPED: no commit in main's history carries a published-source marker (source <40-hex>), so this publish has no base to grade its batch against. An unanswered gate is not a pass. Nothing committed, nothing pushed." >&2
    exit 1
  fi
  if ! git -C "$SRC_TREE" cat-file -e "$LAST_SRC^{commit}" 2>/dev/null; then
    if ! git -C "$SRC_TREE" fetch -q "$URL" "+refs/heads/source:refs/remotes/origin/source"; then
      echo "STOPPED: the last published source commit $LAST_SRC is not in the source tree and it could not be fetched. Nothing committed, nothing pushed." >&2
      exit 1
    fi
    if ! git -C "$SRC_TREE" cat-file -e "$LAST_SRC^{commit}" 2>/dev/null; then
      echo "STOPPED: the last published source commit $LAST_SRC is still not in the source tree after a fetch. Nothing committed, nothing pushed." >&2
      exit 1
    fi
  fi
  GATE_BASE="$LAST_SRC"
  TELL_GATE_OUT=$(python3 "$SRC_TREE/scripts/bank_tell_gate.py" --changed-from "$GATE_BASE" --head HEAD --bank-ref HEAD --repo "$SRC_TREE" 2>&1)
  tell_rc=$?
  printf '%s\n' "$TELL_GATE_OUT" | sed 's/^/  tell gate: /'
  # REFUSED only when the gate itself says so. Exit 1 with no verdict is the gate failing to answer -
  # an unbound variable, a missing file, a crash - and calling that a refusal would blame the bank for
  # a broken check. Both stop the publish; only one of them is the bank's fault, and the log has to say
  # which. Measured on 17 December: an unbound SRC_TREE produced exit 1 and empty output, and this
  # block reported "REFUSED this batch" for a batch that was never read.
  if [ "$tell_rc" = "1" ] && printf '%s' "$TELL_GATE_OUT" | grep -q "VERDICT: REFUSED"; then
    echo "STOPPED: the option-length tell gate REFUSED this batch - the items it would carry repeat the shape that let a candidate score about 60% by picking the second-longest option." >&2
    echo "         Nothing committed, nothing pushed." >&2
    exit 1
  fi
  if [ "$tell_rc" != "0" ]; then
    echo "STOPPED: the option-length tell gate could not run (exit $tell_rc). An unanswered gate is not a pass. Nothing committed, nothing pushed." >&2
    exit 1
  fi
  TELL_GATE_REF="$GATE_BASE"
  echo "== tell gate: passed over $GATE_BASE..$(git -C "$SRC_TREE" rev-parse --short HEAD) (base = the last published source commit, head = the source tree's own checkout)"
fi
# No 2>>"$LOG" here: this script has no LOG variable (the caller redirects its output), and under
# set -u the expansion failed, so every publish on 13 December printed "could not refresh cf-root"
# while the fetch had never run. The fetch is not needed for the decision - cf-root is deliberately
# out of it - but the REFRESH is: on 16 December a fetch failed for a missing key, this script carried
# on, and `git rev-parse origin/cf-root` then answered with a remote-tracking ref left from an earlier
# fetch, nine hours old. A publish was told a tip that no longer existed. A failed fetch leaves the old
# ref in place, so the ref is evidence of nothing: this stops the publish instead of noting it.
if ! git fetch -q "$URL" cf-root:refs/remotes/origin/cf-root; then
  echo "FAIL could not refresh cf-root from $URL - stopping, because a fetch that fails leaves the old remote-tracking ref in place and every read of it after that is yesterday's truth"
  exit 1
fi
# Monotonic: a collector-owned file may only move forwards, and the BYTES decide whether it moved at all.
# The stamp is not the file: equal stamps on two different files is exactly what 14 December produced,
# and a comparison that starts with the stamp calls that "identical". So each pair goes through
# scripts/collector-feed-compare.py, which hashes both copies first and only falls back to the stamp to
# pick a direction when the bytes differ. When the bytes differ and the stamps do not separate them, it
# says no-direction: main's copy is taken (a publish cannot undo a collector) and the line says so
# loudly, because a collector file whose content and stamp disagree is a fact someone should look at.
# Nothing here is "newest of three", because a rule that can pick an older file is not a rule.
subs=0
nodir=0
considered=0
taken_names=""; identical_names=""; compared_names=""
for p in $BOT_PATHS; do
  # THIS BRANCH WARNS AND PROCEEDS. When a path's bytes differ from main's it prints one line saying
  # the pair wants a look and then takes main's copy anyway - so a DIRECTION MISTAKE ON AN OWNERSHIP
  # ROW shows up here as a single warning in the middle of a publish where every other gate is green,
  # and the publish still succeeds. That is exactly how forms/build.py's carried bytes were reverted
  # on 17 December: the row said `source carry,protect`, `protect` put it in this list, and this list
  # restores from main. Anyone editing deploy/ownership.txt should read that line as "your change may
  # already have been undone", not as a note about a stale file.
  # The one list is read by both publishers, so a line may carry a marker: ! is main-only (always
  # taken, never compared) and ? is optional. A trailing / is a directory rule: the rsync excludes it
  # through deploy-excludes.txt, and there is nothing to compare file by file here.
  only=0
  case "$p" in '!'*) only=1; p=${p#!} ;; '?'*) p=${p#?} ;; esac
  case "$p" in
    *"/*")
      # HOW A DIRECTORY ROW ACTUALLY ARRIVES, measured on the 20 December publish rather than reasoned
      # about: `for p in $BOT_PATHS` glob-expands the row in the tree, so `state/liveness/*` arrives as
      # the thirteen stamp files and the FILE branch above compares each one and takes main's copy when
      # they differ. That is what kept every collector record through that publish - "34 considered, 11
      # taken from main, 1 of those with no stamp direction" - and it is why the rule worked even while
      # this branch was unreachable, which it was: it matched `*/` and ownership.mjs prints `dir/*`.
      # THIS BRANCH IS THE GAP THE GLOB CANNOT SEE. A row whose glob matches nothing in the tree arrives
      # literally, and that is the one case the loop above cannot handle: a file main has that the tree
      # does not, which a publish would otherwise leave deleted. It restores main's files for that row.
      # A file the build produced is skipped in both paths - cv/index.html is a page, not a record.
      # THE PATTERN IS THE PRINTED FORM, and it is quoted so the star is literal.      # A DIRECTORY RULE IS NOT A NOTE, AND UNTIL 20 DECEMBER THIS BRANCH TREATED IT AS ONE. The row said
      # the rsync excluded the directory, so the tree could not carry a stale copy - but an rsync exclude
      # stops the BUILD from writing the path and leaves whatever the tree already holds. The tree is not
      # only what this run put there: when a push is rejected, push_main rebases and `exec`s this script
      # again, and the resume starts with `git reset --soft FETCH_HEAD` (line 910), which moves HEAD to
      # the new main and leaves the whole previous attempt's tree in the index and the worktree. Every
      # path main changed in between is then carried back at the old attempt's content by the next
      # `git add -A`. That is exactly how state/liveness/forms-recheck.recheck.json was reverted at
      # 04:23:08Z on 20 December (reflog: reset --soft at 06:23:06, commit d453a37dd at 06:23:08), five
      # seconds after the sweep's own stamp landed. The served pages survive it because the rsync lays
      # the build over them again; a collector record the build never produces does not.
      # So: every file under the directory that the BUILD DID NOT PRODUCE is taken from main. A file the
      # build did produce is left alone - that is the publish's own output, and cv/index.html is a page.
      # >>> collector-dir-restore
      d=${p%"/*"}
      restored=0
      in_main=0
      built=0
      while IFS= read -r f; do
        [ -n "$f" ] || continue
        in_main=$((in_main + 1))
        if [ -n "${DIST:-}" ] && [ -f "$DIST/$f" ]; then
          built=$((built + 1))
          continue
        fi
        if [ ! -f "$f" ] || ! cmp -s <(git show "$MAIN_SHA:$f" 2>/dev/null) "$f"; then
          git checkout -q "$MAIN_SHA" -- "$f" 2>/dev/null || { echo "STOPPED: could not take $f from main. Nothing committed, nothing pushed." >&2; exit 1; }
          echo "     $f: the tree's copy was not main's and the build does not produce it - restored from main"
          restored=$((restored + 1))
        fi
      done <<< "$(git ls-tree -r --name-only "$MAIN_SHA" -- "$d")"
      # A file the tree carries and main does not is a collector record main has never seen. It is named
      # and left alone: deleting one here would destroy a record to tidy a tree.
      only_tree=$(git ls-files -- "$d" | while read -r f; do git cat-file -e "$MAIN_SHA:$f" 2>/dev/null || echo "$f"; done)
      [ -n "$only_tree" ] && echo "     $p: the tree carries $(echo $only_tree | wc -w) file(s) main has not: $(echo $only_tree)"
      echo "     $p: directory rule - $in_main file(s) on main, $built produced by the build, $restored restored from main"
      # <<< collector-dir-restore
      continue ;;
  esac
  considered=$((considered + 1))
  compared_names="$compared_names $p"
  if ! git cat-file -e "$MAIN_SHA:$p" 2>/dev/null; then
    # Missing on main is not older than main. Two cases and both are printed, because "no output" and
    # "nothing considered" are the same thing to a reader and they are not the same thing: a path the
    # build carries and main does not is a new collector file being published for the first time, and it
    # is kept; a path neither side has is simply absent and nothing is deleted.
    if [ -e "$p" ]; then
      echo "     $p: main has no copy, the build does - keeping the build's (new file, nothing to compare)"
    else
      echo "     $p: neither main nor the build carries it - nothing to do, nothing deleted"
    fi
    continue
  fi
  git show "$MAIN_SHA:$p" > /tmp/main-copy.$$ 2>/dev/null || { echo "     $p: could not read main's copy - leaving the build's in place"; rm -f /tmp/main-copy.$$; continue; }
  if [ ! -f "$p" ]; then
    if [ -d "$p" ]; then
      # >>> collector-dir-checkout
      # A DIRECTORY ROW REACHES THIS BRANCH AS A DIRECTORY, and `git checkout main -- documents/` restores
      # THE WHOLE DIRECTORY from main - including the pages the build has just written into it. That is
      # what left github.io's /diplomas/, /documents/ and /jobs/ baking the previous build's entry after
      # the 20 December publish: prerenderpin read 3 of 11 STALE there while pages.dev pinned all 11,
      # because Cloudflare builds every page and github.io is published from this tree. The rsync had
      # written the new pages; this line put main's older ones back, and the pages commit then had nothing
      # to stage for them. A collector directory belongs to main for the files the build does NOT produce;
      # a file it does produce is this publish's own output. So the restore below skips those, by the same
      # rule the directory branch above uses, and names what it left alone.
      d=${p%/}
      restored=0
      kept_built=0
      while IFS= read -r f; do
        [ -n "$f" ] || continue
        if [ -n "${DIST:-}" ] && [ -f "$DIST/$f" ]; then kept_built=$((kept_built + 1)); continue; fi
        if [ ! -f "$f" ] || ! cmp -s <(git show "$MAIN_SHA:$f" 2>/dev/null) "$f"; then
          git checkout -q "$MAIN_SHA" -- "$f" 2>/dev/null || { echo "STOPPED: could not take $f from main. Nothing committed, nothing pushed." >&2; exit 1; }
          restored=$((restored + 1))
        fi
      done <<< "$(git ls-tree -r --name-only "$MAIN_SHA" -- "$d")"
      echo "     $p: collector directory - $restored file(s) taken from main, $kept_built left as the build produced them"
      # <<< collector-dir-checkout
      subs=$((subs + 1))
      rm -f /tmp/main-copy.$$
      continue
    fi
    echo "     $p: main has it and the build does not - taking main's (a publish does not delete a collector file)"
    git checkout -q "$MAIN_SHA" -- "$p" || { echo "STOPPED: could not take $p from main. Nothing committed, nothing pushed." >&2; exit 1; }
    subs=$((subs + 1))
    rm -f /tmp/main-copy.$$
    continue
  fi
  if [ "$only" = "1" ]; then
    if cmp -s /tmp/main-copy.$$ "$p"; then
      echo "     $p: main is the only copy and the build's bytes already match it - nothing to carry"
      identical_names="$identical_names $p"
    else
      echo "     $p: main is the only copy - the build carries a stale mirror of it, taking main's"
      git checkout -q "$MAIN_SHA" -- "$p" || { echo "STOPPED: could not take $p from main. Nothing committed, nothing pushed." >&2; exit 1; }
      subs=$((subs + 1)); taken_names="$taken_names $p"
    fi
    rm -f /tmp/main-copy.$$
    continue
  fi
  line=$(python3 "$COLLECTOR_COMPARE" "$p" /tmp/main-copy.$$)
  verdict=${line%% *}; rest=${line#* }
  set -- $rest
  osha=$1; tsha=$2; ostamp=$3; tstamp=$4; obytes=$5; tbytes=$6
  case "$verdict" in
    identical)
      echo "     $p: identical bytes (sha ${osha}, ${obytes} B) - nothing to carry, whatever the stamps say"
      identical_names="$identical_names $p"
      ;;
    take-theirs)
      echo "     $p: the bytes differ (build ${osha} ${obytes} B stamped ${ostamp}, main ${tsha} ${tbytes} B stamped ${tstamp}) - main is newer, taking main's copy"
      git checkout -q "$MAIN_SHA" -- "$p" || { echo "STOPPED: could not take $p from main. Nothing committed, nothing pushed." >&2; exit 1; }
      subs=$((subs + 1)); taken_names="$taken_names $p"
      ;;
    keep-ours)
      echo "     $p: the bytes differ (build ${osha} ${obytes} B stamped ${ostamp}, main ${tsha} ${tbytes} B stamped ${tstamp}) - the build is newer, keeping it"
      ;;
    no-direction)
      echo "     $p: THE BYTES DIFFER AND THE STAMPS DO NOT SAY WHICH IS NEWER (tree ${osha} ${obytes} B stamped ${ostamp}, main ${tsha} ${tbytes} B stamped ${tstamp}) - taking main's, a publish cannot undo a collector. This pair wants a look: a collector file whose content and stamp disagree."
      git checkout -q "$MAIN_SHA" -- "$p" || { echo "STOPPED: could not take $p from main. Nothing committed, nothing pushed." >&2; exit 1; }
      subs=$((subs + 1)); taken_names="$taken_names $p"
      nodir=$((nodir + 1))
      ;;
    *)
      echo "STOPPED: could not compare $p with main's copy (verdict '${verdict:-none}'). Nothing committed, nothing pushed." >&2
      rm -f /tmp/main-copy.$$
      exit 1
      ;;
  esac
  rm -f /tmp/main-copy.$$
done
echo "== collector-owned paths: $considered considered, $subs taken from main, $nodir of those with no stamp direction (every file above has a line)"
echo "   compared:${compared_names:- none}"
echo "   took from main:${taken_names:- none}"
echo "   already identical:${identical_names:- none}"

# The page's inline copy of the courses feed is written by the BUILD (scripts/courses-inline.mjs, from
# prerender). A publish ships a dist it did not rebuild, and the courses sweep re-stamps the feed on
# main between publishes, so main's page can carry a tag older than main's own feed. On 14 December the
# page's copy was stamped 03:35:34 while the feed was stamped 07:33:38: the same 125 rows, so nothing
# was wrong yet, and a course pruned from the feed would have stayed on offer to a crawler until the
# next publish - silently, with no error and no network request. So the publish re-derives the tag from
# the feed it is actually shipping, in the tree it is about to commit. One function, one input, and the
# last writer is the one that knows both.
if [ -f "$TREE/courses/index.html" ] && [ -f "$TREE/courses/index.json" ]; then
  if ! EMBED=$(node /downloads/pub/scripts/courses-inline.mjs --tree "$TREE" 2>&1); then
    echo "STOPPED: could not rebuild the page's inline courses tag from the feed being published: $EMBED" >&2
    exit 1
  fi
  echo "     $EMBED"
fi


# The served marker, so github.io says which source built it. pages.dev has carried one since the
# cf-root publisher started writing it; github.io carried nothing, which meant that for one of the
# two hosts the only evidence the two run the same build was a content comparison with a base-path
# normalising step that had to be trusted. A fact we rely on should be recorded by both sides.
[ -n "${SRC:-}" ] || { echo "STOPPED: no source sha in the commit message, so the deploy marker would name nothing. Nothing committed, nothing pushed." >&2; exit 1; }
python3 - "$PWD/deploy-source.json" "$SRC" <<'MARKER' || { echo "STOPPED: could not write the deploy-source marker. Nothing committed, nothing pushed." >&2; exit 1; }
import json, sys, datetime
path, source = sys.argv[1], sys.argv[2]
json.dump({
    "source": source,
    "written_at": datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat(),
    "host": "github.io",
    "written_by": "deploy-publish.sh",
}, open(path, "w", encoding="utf-8"), indent=2, sort_keys=True)
MARKER
echo "== deploy-source.json names source ${SRC:0:10} for github.io"

# ---- a publish may not write a collector file it does not produce --------------------------------
# The restore above makes the tree's copy of a collector directory match main, except where the build
# produced the file. This is the backstop: it reads what is actually staged, so a directory row somebody
# adds without a restore, a path the restore missed, or a build that writes into a collector's directory
# stops the publish with the file named instead of landing as a revert. A guard that cannot see the
# ownership list stops too - "no rows" and "no reverts" must not read the same, and an unanswered gate
# is not a pass.
# >>> refuse-collector-revert
refuse_collector_revert() {
  own_file=${OWNERSHIP_FILE:-/downloads/pub/deploy/ownership.txt}
  own_root=$(cd "$(dirname "$own_file")/.." 2>/dev/null && pwd)
  protect_dirs=$( ( cd "$own_root" && node scripts/ownership.mjs --paths dir ) 2>/dev/null )
  if [ -z "$protect_dirs" ]; then
    echo "STOPPED: the ownership rule answered no directory rows, so this publish cannot tell a collector path from its own. Nothing committed, nothing pushed." >&2
    exit 1
  fi
  bad=""
  for f in $(git diff --cached --name-only); do
    for d in $protect_dirs; do
      case "$f" in
        $d)
          [ -n "${DIST:-}" ] && [ -f "$DIST/$f" ] && continue   # the build produced it; the publish may write it
          main_blob=$(git rev-parse -q --verify "$MAIN_SHA:$f" 2>/dev/null || true)
          staged_blob=$(git rev-parse -q --verify ":$f" 2>/dev/null || true)
          if [ -n "$main_blob" ] && [ -n "$staged_blob" ] && [ "$main_blob" != "$staged_blob" ]; then
            bad="$bad $f"
          fi
          ;;
      esac
    done
  done
  if [ -n "$bad" ]; then
    echo "STOPPED: the commit would write collector-owned path(s) that this build does not produce and whose bytes are not main's:$bad. A publish does not revert a collector; nothing committed, nothing pushed." >&2
    exit 1
  fi
}
# <<< refuse-collector-revert

# ---- EVERY PAGE IN THE TREE BAKES THE ENTRY THIS BUILD MADE, BEFORE ANYTHING IS PUSHED --------------
# The property is about this publish's own output, so it needs no instrument and no other checkout: the
# dist names one entry chunk, and a prerendered page that bakes a different one is a page that will run
# an older build. On 20 December three of them did - github.io's /diplomas/, /documents/ and /jobs/ baked
# the previous entry while index.html named the new one - because a collector-directory restore put main's
# older pages back over the build's. That was invisible until a person walked the chunks. This refuses it
# at staging, where nothing has gone out and a refusal costs nothing.
# A page that bakes NO entry is counted and not refused: the head-asset checker owns that allowlist.
# >>> prerender-pin-preflight
prerender_pin_preflight() {
  pin_entry=$(grep -o 'assets/index-[A-Za-z0-9_-]*\.js' "$DIST/index.html" 2>/dev/null | head -1)
  if [ -z "$pin_entry" ]; then
    echo "STOPPED: the dist's index.html names no entry chunk, so this publish cannot say which build its pages must bake. Nothing committed, nothing pushed." >&2
    exit 1
  fi
  pin_checked=0
  pin_bare=0
  pin_stale=""
  while IFS= read -r page; do
    [ -n "$page" ] || continue
    baked=$(grep -o 'assets/index-[A-Za-z0-9_-]*\.js' "$page" 2>/dev/null | head -1)
    if [ -z "$baked" ]; then pin_bare=$((pin_bare + 1)); continue; fi
    pin_checked=$((pin_checked + 1))
    [ "$baked" = "$pin_entry" ] || pin_stale="$pin_stale ${page#./}($baked)"
  done <<< "$(find . -name '*.html' -not -path './.git/*' | sort)"
  if [ -n "$pin_stale" ]; then
    echo "STOPPED: page(s) in the tree bake an entry this build did not make. The dist made $pin_entry; these bake another:$pin_stale. Nothing committed, nothing pushed." >&2
    exit 1
  fi
  echo "     prerender pin: $pin_checked page(s) bake $pin_entry, $pin_bare bake none (allowlisted), 0 stale"
}
# <<< prerender-pin-preflight
prerender_pin_preflight

# ---- PREFLIGHT: has main moved under this build? ---------------------------------------------------
# THE GAP THE TWO PHASES LEAVE. Phase one below pushes everything that is not HTML - build-id.json, the
# asset chunks, and every non-HTML data file - and its safety argument is that "the pages still name the
# previous build's chunks, which are still in the tree, so nothing a reader can load is broken by this
# commit". That is true for the entry chunk and false for the data. On 24 December a CV gate refused
# between the two phases and github.io was left serving a page that loads the previous bundle beside a
# bank/index.json declaring 1,663 gulf items while that bundle held 1,657: a candidate saw a count six
# higher than the bank could serve.
#
# The cause is that a build is a snapshot of main and the collectors do not stop while it runs. The build
# reads main's collector files and derives served files from them; if main moves after that, the tree
# holds a generation main has already left. So the inputs the build DERIVES FROM are compared against
# main by bytes, here, before anything is staged or pushed - and a moved input is a rebuild, not a push.
# This compares the TREE against main rather than the build against main, which is the distinction that
# let 24 December's publish report "already identical" about files the host would never serve.
if [ -f "$SRC_TREE/scripts/check-publish-inputs.mjs" ]; then
  if ! node "$SRC_TREE/scripts/check-publish-inputs.mjs" --tree "$SRC_TREE" --main "$MAIN_SHA"; then
    echo "STOPPED: main moved after this build started, so the files derived from it are one generation behind. Rebuild and publish again. Nothing committed, nothing pushed." >&2
    exit 1
  fi
else
  echo "STOPPED: scripts/check-publish-inputs.mjs is not in $SRC_TREE, so whether main moved under this build cannot be answered." >&2
  exit 1
fi

git add -A

# Phase one: everything that is not HTML. The pages still name the previous build's chunks, which
# are still in the tree, so nothing a reader can load is broken by this commit.
git reset -q -- '*.html' 2>/dev/null || true
# ---- report: what this publish writes that the build did not produce ------------------------------
# A REPORT, NOT A REFUSAL - main's decision, 20 December 2026. The declared collector set is the part
# that is tested, and a refusal rule covering every other path would be a guess, and a wrong guess there
# stops the site updating. So a publish names what it is about to write outside its own dist whose bytes
# do not match main, one line per path plus a count, and carries on. A week of quiet counts is the
# evidence a rule would need; a named path is the case to write it from rather than invent one.
# >>> report-unbuilt-writes
report_unbuilt_writes() {
  n=0
  for f in $(git diff --cached --name-only); do
    if [ -n "${DIST:-}" ] && [ -f "$DIST/$f" ]; then continue; fi
    main_blob=$(git rev-parse -q --verify "$MAIN_SHA:$f" 2>/dev/null || true)
    staged_blob=$(git rev-parse -q --verify ":$f" 2>/dev/null || true)
    if [ "$main_blob" != "$staged_blob" ]; then
      echo "     unbuilt write: $f (main ${main_blob:0:12} -> this ${staged_blob:0:12})"
      n=$((n + 1))
    fi
  done
  echo "     unbuilt writes: $n path(s) staged that the dist does not produce and that differ from main"
}
# <<< report-unbuilt-writes

# ---- THE INSTALL CLOUDFLARE RUNS, ASKED BEFORE ANYTHING IS PUSHED (24 December 2026) --------------
# npm ci is the command Cloudflare runs on the trees it builds, and it refuses a tree whose
# package.json and its lock disagree. That check existed, but it ran in phase three - after both main
# pushes - so a lock that could not install left main published and cf-root untouched. That is the 18
# December shape: main moved, pages.dev did not, and every gate that had run had passed. The condition
# is knowable before the first push, so it is asked here, where a refusal leaves nothing behind. Phase
# three keeps its own check because root-tree is not staged until then; this is the pre-push half, and
# it asks it of the deploy tree and of the source tree whose package files root-tree will carry.
for T in "$TREE" "$SRC_TREE"; do
  if [ ! -f "$T/package-lock.json" ]; then
    echo "STOPPED: $T has no package-lock.json, so npm ci cannot install it and Cloudflare would refuse this tree. Nothing committed, nothing pushed." >&2
    exit 1
  fi
  if ( cd "$T" && npm ci --dry-run > "/tmp/ci-pre-$(basename "$T").log" 2>&1 ); then
    echo "pre-push lock check: $(basename "$T") npm ci --dry-run ok"
  else
    echo "STOPPED: $(basename "$T") cannot npm ci - package.json and package-lock.json disagree, and Cloudflare refuses such a tree. Nothing committed, nothing pushed. The install says:" >&2
    tail -8 "/tmp/ci-pre-$(basename "$T").log" >&2
    exit 1
  fi
done

# The head-asset checker is the other gate between the phases that can refuse for a condition that was
# already true before the push: if the tree lost the checker or its allowlist, the publish used to push
# the assets and only then say so. The files' presence is a fact about the tree, so it is asked here.
for f in "$TREE/scripts/check-head-assets.mjs" "$TREE/scripts/head-asset-allowlist.json"; do
  if [ ! -f "$f" ]; then
    echo "STOPPED: $f is missing, so this publish could not prove the pages it is about to push are renderable. Nothing committed, nothing pushed." >&2
    exit 1
  fi
done
echo "pre-push file check: the head-asset checker and its allowlist are in the tree"

refuse_collector_revert
report_unbuilt_writes
if git diff --cached --quiet; then
  echo "== phase 1: no non-HTML change to publish"
else
  git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "$MSG (assets)"
  commit_status=$?
  if [ "$commit_status" -ne 0 ]; then
    echo "STOPPED: the assets commit failed. Nothing pushed." >&2
    exit "$commit_status"
  fi
  push_main assets || { echo "STOPPED: the assets push failed." >&2; exit 1; }
  printf 'phase=assets at=%s run=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$PUB_RUN_ID" > "$PUB_STATE"
  echo "PUBLISHED (assets): $(git log --oneline -1)"
fi

# The ordering is checked, not assumed. A page change is pending (page_change). If main now names this
# build's entry chunk, the HTML went up with the assets commit and the wait below would be measuring a
# page that is already live: the one state this script must never carry on from.
if ! git fetch -q "$URL" main; then
  echo "STOPPED: could not re-read main after the assets push, so the ordering cannot be checked. Nothing more pushed." >&2
  exit 1
fi
post_entry=$(git show FETCH_HEAD:index.html 2>/dev/null | grep -o 'assets/index-[A-Za-z0-9_-]*\.js' | head -1)
if [ "$page_change" = "1" ] && [ "$post_entry" = "$this_entry" ]; then
  echo "STOPPED: main named $pre_entry before this publish and now names $this_entry, while the pages are still unpushed: the HTML reached main with the assets and its chunk was never waited for. The phases ran out of order; nothing more pushed." >&2
  exit 1
fi

# Wait for the entry chunk this build's HTML names to answer from the live site. If it never does,
# the HTML stays where it is: the site keeps serving the previous build, which is intact, instead
# of switching to a page whose script is not there.
entry=$(grep -o 'assets/index-[A-Za-z0-9_-]*\.js' "$DIST/index.html" | head -1)
if [ -n "$entry" ]; then
  ok=0
  for i in $(seq 1 "$POLL_TRIES"); do
    code=$(curl -s -o /dev/null -w '%{http_code}' "$SITE/$entry?p=$i" || echo 000)
    if [ "$code" = "200" ]; then ok=1; echo "== entry live: $entry answered 200 on try $i"; break; fi
    sleep "$POLL_WAIT"
  done
  if [ "$ok" -ne 1 ]; then
    echo "STOPPED: $entry did not answer 200 from $SITE; the HTML was not pushed." >&2
    exit 1
  fi
else
  echo "== no entry chunk in dist/index.html; nothing to wait for"
fi

# ---- every asset the new HTML names must already be served ---------------------------------------
# 12 December 2026: this script waited for the entry chunk and for nothing else. At 15:58:27Z
# /nursegulf/assets/index-raGXlV7O.css answered 404 with the 27,457-byte SPA fallback page as its
# body, while the HTML that named it was already reachable; twenty seconds later the same URL
# answered 200 text/css at 346,682 bytes. A reader in that window got an unstyled page, and
# max-age=600 on the 404 keeps it that way for ten minutes after the asset lands. So the HTML may
# only become reachable once every stylesheet and module script its head names answers with the
# bytes the tag asked for. The gap was exactly one asset wide, and this is the wait that closes it.
HEADS="$TREE/scripts/check-head-assets.mjs"
HEAD_ALLOW="$TREE/scripts/head-asset-allowlist.json"
if [ ! -f "$HEADS" ]; then
  echo "STOPPED: no head-asset checker at $HEADS, so this publish cannot prove the pages it is about to push are renderable. Nothing pushed." >&2
  echo "         The checker and its allowlist live in scripts/ on source; a publish whose tree is missing them is a tree that lost a file, not a check to skip." >&2
  exit 1
fi
HEAD_PAGES=/tmp/head-pages.$$
find "$DIST" -name '*.html' > "$HEAD_PAGES"
if ! node "$HEADS" --base "$SITE" --dist-root "$DIST" --html-list "$HEAD_PAGES" \
     --allowlist "$HEAD_ALLOW" --sitemap "$DIST/sitemap.xml" --wait 120; then
  rm -f "$HEAD_PAGES"
  echo "STOPPED: a page about to be published names an asset that is not being served yet, or names none at all. The HTML was not pushed; the pages in the tree are unchanged." >&2
  exit 1
fi
rm -f "$HEAD_PAGES"

# Phase two: the pages.
git add -A
refuse_collector_revert
report_unbuilt_writes
if git diff --cached --quiet; then
  # Nothing to stage while the pages still differ from main's means the page change went out somewhere
  # else - the assets commit, or an earlier attempt. That is the out-of-order state, and it must be
  # loud rather than a line that reads like a quiet publish.
  if [ "$page_change" = "1" ]; then
    echo "STOPPED: the pages differ from main's but nothing is staged for them, so the page change reached main by another path. Nothing more pushed." >&2
    exit 1
  fi
  echo "== phase 2: no page change to publish"
else
  git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "$MSG"
  commit_status=$?
  if [ "$commit_status" -ne 0 ]; then
    echo "STOPPED: the pages commit failed. Nothing pushed." >&2
    exit "$commit_status"
  fi
  push_main pages || { echo "STOPPED: the pages push failed." >&2; exit 1; }
  # <<< github-io-build-commit
  # pages.dev's build-id names the cf-root commit Cloudflare built; github.io's named nothing, so the
  # host Abdullah shares could not say which build it serves. That stopped being a record nicety on
  # 24 December, when a guard that decides "same generation, so a content difference is real" by
  # comparing source_sha produced a false red: a feed carry moves cf-root and rebuilds pages.dev while
  # source_sha stays put, so the guard compared two different builds while both hosts named one source.
  #
  # What this writes is the commit that CARRIED this build's files into main - the pages commit just
  # pushed - and it writes it as its own single-file commit, because a file cannot name the commit
  # that contains it. So github.io's build-id names the build, and the commit above it changes one
  # file. It is non-fatal: a stamp that does not land leaves the host candid ("unnamed"), which is
  # worse than complete and better than a failed publish.
  PAGES_COMMIT=$(git -C "$TREE" rev-parse HEAD)
  if [ -n "$PAGES_COMMIT" ] && [ -f "$TREE/build-id.json" ] && jq -e . "$TREE/build-id.json" >/dev/null 2>&1; then
    _bid_tmp=$(mktemp)
    # -c keeps the file in the compact shape the build writes it in, so the stamp commit's diff is the
    # one field and not a reformat of the whole file.
    if jq -c --arg bc "$PAGES_COMMIT" '. + {build_commit:$bc}' "$TREE/build-id.json" > "$_bid_tmp"; then
      mv "$_bid_tmp" "$TREE/build-id.json"
      if [ -n "$(git -C "$TREE" status --porcelain build-id.json)" ]; then
        git -C "$TREE" add build-id.json
        if git -C "$TREE" commit -q -m "$MSG (build-id: names the commit that carried this build)"; then
          push_main build-id || echo "WARN the build-id stamp did not reach main; the publish continues and github.io will keep saying build_commit unnamed" >&2
        fi
      fi
    else
      rm -f "$_bid_tmp"
      echo "WARN could not write build_commit into build-id.json; github.io will keep saying build_commit unnamed" >&2
    fi
  fi
  # >>> github-io-build-commit
  printf 'phase=pages at=%s run=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$PUB_RUN_ID" > "$PUB_STATE"
  echo "PUBLISHED (pages): $(git log --oneline -1)"
fi

# ---- the site has to answer for the tree -------------------------------------------------------
# A page deleted from the tree can keep answering 200 from an edge copy the origin no longer has.
# The only test is the same URL twice: as written, and with a query string the edge has never seen.
# The retired ids are probed by name because they are absent from the sitemap, so a crawl of the
# sitemap alone would call a stale site clean. The two classes are not the same claim: a published
# path answering differently blocks the publish; a withdrawn path still answering from a stale edge
# copy is reported and does not, because that copy can be one we have no lever to clear and blocking
# every publish on it would stop the site improving until the host changes.
PROBE=/downloads/nightly/check-served-probe.mjs
RETIRED=/downloads/nightly/retired-ids.txt
if [ -f "$PROBE" ]; then
  probe_ok=0
  for i in 1 2 3 4 5 6; do
    if node "$PROBE" --base "$SITE" --sitemap --retired-file "$RETIRED"; then probe_ok=1; break; fi
    echo "== served probe disagreed on try $i; re-probing in 20s"
    sleep 20
  done
  if [ "$probe_ok" -ne 1 ]; then
    echo "STOPPED: the served site does not answer for the tree; the paths are named above." >&2
    exit 1
  fi
else
  echo "== no served probe at $PROBE; this publish was not gated on the site answering"
fi

# ---- phase three: the pages.dev origin ----------------------------------------------------------
# pages.dev is built by Cloudflare from the cf-root branch. That is a different ref, not a second
# host of the same one: writing main alone reaches github.io and leaves the main site on an older
# generation, which is how a week of green same-generation checks compared two hosts while only one
# of them was being written. Same source commit, same subject naming it, same run. A publish that
# reaches one host is not a publish.
if [ "${SKIP_CFROOT:-0}" = "1" ]; then
  echo "== phase 3: skipped by SKIP_CFROOT"
else
  printf "phase=cfroot at=%s run=%s\n" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$PUB_RUN_ID" > "$PUB_STATE"
  export CFROOT_LOG="${CFROOT_LOG:-/tmp/publish-cfroot.log}"
  # npm ci is the command Cloudflare runs, and it refuses a tree whose package.json and lock disagree.
  # On 15 December cf-root's lock was missing axe-core@4.14.1 and every pages.dev build from 19:13Z
  # failed, while every green run of ours was a build of source: smoke.yml triggers on pushes to source
  # only, so the two refs the host installs were never installed by anything of ours. This is the cheap
  # half of closing that hole - seconds, on every publish, on both trees the host builds.
  for T in /downloads/ng-final /downloads/root-tree; do
    if [ ! -f "$T/package-lock.json" ]; then
      echo "STOPPED: $T has no package-lock.json, so npm ci cannot install it and Cloudflare would refuse this tree" >&2
      exit 1
    fi
    if ( cd "$T" && npm ci --dry-run > "/tmp/ci-dry-$(basename "$T").log" 2>&1 ); then
      echo "lock check: $(basename "$T") npm ci --dry-run ok"
    else
      echo "STOPPED: $(basename "$T") cannot npm ci - package.json and package-lock.json disagree, and Cloudflare refuses such a tree. The install says:" >&2
      tail -8 "/tmp/ci-dry-$(basename "$T").log" >&2
      exit 1
    fi
  done
  if bash /downloads/publish-cfroot.sh "$MSG"; then
    # PUSHED IS NOT PUBLISHED (24 December 2026). This line used to say PUBLISHED here, for a push, and on
    # 24 December it printed "PUBLISHED (pages.dev): ea17d8414" at 08:49 while pages.dev was serving the
    # previous build - a true sentence about the push, read as a sentence about the host. One word per
    # event: the push is reported as a push, and PUBLISHED is printed below only after the gate has read
    # the served build-id and found it naming the source this publish carries.
    echo "PUSHED (pages.dev): $(git -C /downloads/root-tree log --oneline -1) - the deploy is verified below, not by this line"
    # Both trees are pushed. That is not the same as both hosts serving the same site: pages.dev is
    # built by Cloudflare after the push, and twice on 11 Dec a publish reported success while the
    # two hosts were on different builds. So the last thing a publish does is read what a reader
    # receives on both, with a bounded wait for the Cloudflare build.
    if ! bash /downloads/nightly/check-hosts-agree.sh; then
      echo "STOPPED: both trees were pushed but the two hosts do not serve the same site; the table above says which file and what each host said." >&2
      exit 1
    fi
    # The gate has now read both hosts' build-id.json and found each naming the source this publish
    # carries; its own line names the build commits it compared. So this one can say published.
    echo "PUBLISHED (pages.dev): $(git -C /downloads/root-tree log --oneline -1) - both hosts serve the source this publish carries, verified above"
  else
    echo "STOPPED: main was published but the pages.dev tree was not; the two hosts are now on different generations." >&2
    exit 1
  fi
fi

# ---- the deploy ledger: NOT WRITTEN HERE, and that is the decision ---------------------------------
# This block used to call scripts/write-deploy-ledger.py --path guardian/deploy-ledger.jsonl. That
# script lives on source and is in no carry list, so it never reached the deploy tree, and the call
# failed on every publish from the day it shipped (586028481, 16 December 15:06) - seventeen publishes
# and seventeen honest warnings, no record and no action. On 17 December the record it was aiming at
# turned out to exist already: origin/guardian carries guardian/deploy-ledger.jsonl, written by
# guardian/instruments/deployledger.py, one row per (host, deploy) with a corroboration verdict read
# from the served entry. Two designs at one path - per-host rows with a verdict there, one row with
# host "both" and a status field here - on different branches, neither reading the other. Carrying the
# script would have made the publisher a second writer to a ledger it does not own; the publisher was
# claiming a record it was never writing, so the call is gone rather than fixed. If a publisher-side
# per-publish record is ever wanted, it belongs at a path of its own with the reader built first.
# Deliberately NOT reintroduced by adding the script to CARRIED_SCRIPTS.
PUB_TS="${PUB_TS:-$(date -Is)}"

# ---- the refresh dispatch, last --------------------------------------------------------------
# This was written before the pages push until 12 Dec 2026. That made every publish dispatch a
# refresh which then raced the publish's own phase three: the run's carry commits landed on cf-root
# mid-rebase and phase three stopped with "rebase onto cf-root failed", leaving main published and
# pages.dev on an older generation. The signal is now the last thing a publish does, after both
# hosts agree, so the work it starts cannot collide with the publish that started it.
# A dispatch that does not go out is a warning, not a stop: the site is already published and
# agreeing, and the five-hourly cron carries the refresh too.
PUB_TS="${PUB_TS:-$(date -Is)}"
printf '# Dispatch signal for feeds-refresh.yml. The publish rewrites the line below on every deploy;\n# the workflow reads none of it and only watches this path.\ndispatched %s by publish %s\n' \
  "$PUB_TS" "$(git -C /downloads/pub rev-parse --short HEAD)" > feeds-refresh.trigger
# 17 December: this was one && chain, `git add feeds-refresh.trigger guardian/deploy-ledger.jsonl`.
# The ledger file is absent from the deploy tree on most publishes, so git add exited non-zero, the
# chain stopped before the commit and the push, and the dispatch never went out - while the publish
# reported success with a WARNING and then stamped publish.publish with the dispatch instant that had
# not occurred. A file that is sometimes absent must not be able to take the dispatch with it. The
# ledger half of that chain is now gone entirely: the publisher does not write the deploy ledger at
# all, so there is nothing to stage and no second file that can fail here.
dispatch_ok=0
if ! git add feeds-refresh.trigger; then
  warn dispatch-stage-trigger "could not stage feeds-refresh.trigger; the dispatch will not go out"
fi
if git diff --cached --quiet; then
  warn dispatch-nothing-staged "nothing was staged for the dispatch, so no commit was made and nothing was pushed"
elif git commit -q -m "$MSG (dispatch)" \
   && { git push "$URL" HEAD:main || { git fetch -q "$URL" main && git rebase FETCH_HEAD && git push "$URL" HEAD:main; }; }; then
  dispatch_ok=1
  echo "== dispatched feeds-refresh.yml from $(git rev-parse --short HEAD)"
else
  warn dispatch-push-failed "the site is published and both hosts agree, but the refresh dispatch did not push. The five-hourly cron still runs it."
fi

# ---- build-id.json, verified as a THIRD READING on both hosts ---------------------------------------
# The stamp exists so nobody has to take a report's word for what a host serves, and until now the only
# thing that checked it was me, by hand, on the afternoon it was written. A gate that exists only on the
# day it was written is the defect this whole day was about. So it runs here, on every publish, and its
# three parts are printed whether they pass or fail:
#   1 source_sha - the stamp names the commit THIS publish pushed
#   2 entry      - the entry it names is served right now, with a javascript content type
#   3 entry hash - those bytes hash to entry_sha256
# Parts 2 and 3 passing while 1 fails is the shape that hid the defect for an hour: pages.dev served
# github.io's stamp, so it described a real file that this host did not have. One verdict would have said
# "healthy"; three parts say which question failed.
#
# It is a WARNING and not a STOP, deliberately: the site is already published and agreeing by now, and a
# stop here would mark a good publish failed without unpublishing anything. But it is not silence either -
# the failing parts are printed and named, and pages.dev gets a bounded wait because its stamp arrives
# with the write-back's own deploy, which is a second Cloudflare build.
BID_RESULT=""
for _bid_host in "https://apdullah111.github.io/nursegulf" "https://nursegulf.pages.dev"; do
  _bid_ok=0
  _bid_out=""
  _bid_tries=1
  case "$_bid_host" in *pages.dev*) _bid_tries=12 ;; esac   # 12 x 30s = 6 minutes for the second deploy
  for _bid_i in $(seq 1 "$_bid_tries"); do
    _bid_out=$(node "$SRC_TREE/scripts/check-build-id.mjs" --host "$_bid_host" --expect "$SRC" 2>&1) && { _bid_ok=1; break; }
    [ "$_bid_i" -lt "$_bid_tries" ] && sleep 30
  done
  printf '%s\n' "$_bid_out" | sed 's/^/  build-id: /'
  if [ "$_bid_ok" = "1" ]; then
    BID_RESULT="$BID_RESULT $_bid_host=pass"
  else
    BID_RESULT="$BID_RESULT $_bid_host=FAIL"
  fi
done
case "$BID_RESULT" in
  *FAIL*)
    warn build-id-unverified "build-id.json did not verify on:$BID_RESULT - the site is published and both hosts agree, and the failing parts are printed above. A missing or wrong stamp is not a failed publish, but it is not a pass either, and the next publish will print it again until it is fixed." ;;
  *)
    echo "== build-id.json verified on both hosts: source $SRC, the named entry served, its bytes hashed to entry_sha256" ;;
esac

# ---- the publish's own stamp, last ---------------------------------------------------------------
# publish.publish is stamped with the instant this publish wrote into feeds-refresh.trigger, not the
# shell's clock at the end, so the record is the publish's own and a slow publish cannot look fresher
# than it was. It has "gates": false in the registry: a gate that refused on the stamp the gate itself
# refreshes could never let a publish through. A stamp that does not land is a warning, not a stop -
# the site is already published and agreeing - but the daily checker will report it MISSING, which is
# the message the next person needs.
PUB_UTC="$(date -u -d "$PUB_TS" +%Y-%m-%dT%H:%M:%SZ)"
# 17 December: the stamp records whether the dispatch above actually reached main. Before this field
# the record carried the dispatch instant either way, so a failed push read exactly like a successful
# one and the only trace was a WARNING in a log nobody reads twice.
if [ "${dispatch_ok:-0}" = "1" ]; then dispatch_state=pushed; else dispatch_state=failed; fi
if python3 scripts/liveness_stamp.py --job publish.publish --timestamp "$PUB_UTC" --push-url "$URL" ${TELL_GATE_REF:+--gate "bank_tell_gate@$TELL_GATE_REF"} \
   --dispatch "$dispatch_state" --commit; then
  # THE BOUND IS THE REGISTRY'S, AND THE LOG SAYS SO. main's instruction, 20 December 2026. The
  # number is not written here: liveness_stamp.py reads cadence_minutes and stale_after_minutes from
  # state/liveness/registry.json and records both in the stamp, so a reader of the log and a reader
  # of the stamp are looking at the same value, and changing the tolerance is an edit to the registry
  # and not to this file. A registry that cannot be read here says so rather than quoting a number
  # from somewhere else, because "no reading" and "the usual tolerance" must not look the same.
  _pp_line=$(python3 - <<'PYP' 2>/dev/null || true
import json
try:
    reg = json.load(open('state/liveness/registry.json'))
except Exception:
    print('the registry could not be read here, so no tolerance is quoted')
    raise SystemExit(0)
for e in reg.get('jobs', []):
    if e.get('job') == 'publish.publish':
        print('tolerance %sm, cadence %sm, both read from state/liveness/registry.json'
              % (e.get('stale_after_minutes'), e.get('cadence_minutes')))
        raise SystemExit(0)
print('publish.publish is not in the registry, so no tolerance is quoted')
PYP
)
  [ -n "$_pp_line" ] || _pp_line='the registry could not be read here, so no tolerance is quoted'
  echo "== stamped publish.publish at $PUB_UTC - $_pp_line"
else
  warn publish-stamp-not-landed "the site is published and both hosts agree, but the publish's liveness stamp did not land."
fi

# ---- THE PUBLISH SAYS WHICH TREES IT MOVED, AND ONLY THEN IS IT DONE ---------------------------------
# The last line names both branches and the source commit, so a log that ends mid-sentence can never again
# look like a publish that worked. Both tips are read from the remote: what matters is what was pushed, not
# what this shell believes. The marker is removed only after that line prints, so an interruption anywhere
# leaves the record the next run refuses on.
# ---- WHAT EACH HOST SAYS IT IS RUNNING ---------------------------------------------------------------
# Nothing in the system measured this before 20 December, and that is why a split went unseen: htmlparity
# normalises hashed asset names by design, hostparity compares sizes within a tolerance, and prerenderpin
# passes a host that is internally consistent on an older build. On that night github.io served source
# e52b215d7 while pages.dev still served 7853112505, and every instrument was green; it was caught by a
# person walking the chunks. So the publish reads each host's OWN build marker - deploy-source.json on the
# mirror, build-id.json on pages.dev - and prints one line per host: the sha it names, the sha this publish
# made, and a verdict. A REPORT, not a refusal, until there is a week of it; a host that cannot be read says
# so rather than passing, because "no reading" and "same build" must not look the same.
# >>> report-host-builds
report_host_builds() {
  for pair in "github.io|https://apdullah111.github.io/nursegulf/deploy-source.json|source" "pages.dev|https://nursegulf.pages.dev/build-id.json|source_sha"; do
    rh_host=${pair%%|*}; rh_rest=${pair#*|}; rh_url=${rh_rest%%|*}; rh_field=${rh_rest##*|}
    rh_got=$(curl -fsS --max-time 20 "$rh_url" 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin).get(sys.argv[1]) or "")' "$rh_field" 2>/dev/null)
    if [ -z "$rh_got" ]; then
      echo "     host build: $rh_host - CANNOT READ its build marker ($rh_url), so this publish cannot say what that host serves"
    elif [ "$rh_got" = "${SRC:-}" ]; then
      echo "     host build: $rh_host - $rh_got, the source this publish made: up to date"
    else
      echo "     host build: $rh_host - $rh_got, this publish made ${SRC:-unknown}: BEHIND (the mirror builds its own commit, so a few minutes is normal and a long gap is not)"
    fi
  done
}
# <<< report-host-builds
report_host_builds
# AND PER ROUTE: the entry each served page bakes against the entry that host's own build made. The
# staging check above catches a bad tree before it is pushed; this catches the case where the staging was
# right and something downstream was not - a host serving an older build, a page restored after the push,
# a deploy that half-applied. The entry that host's build made comes from its own build-id.json, so the
# comparison is host-against-itself and needs no assumption that the two hosts hash alike (they do not).
# A route that cannot be read is named as unreadable, never counted as a pass.
# >>> report-route-pins
report_route_pins() {
  rp_routes="/ /learn/ /documents/ /jobs/ /diplomas/ /courses/ /scholarships/ /events/ /credits/ /interview/ /cv/"
  for pair in "github.io|https://apdullah111.github.io/nursegulf" "pages.dev|https://nursegulf.pages.dev"; do
    rp_host=${pair%%|*}; rp_base=${pair#*|}
    rp_entry=$(curl -fsS --max-time 20 "$rp_base/build-id.json" 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin).get("entry_name") or "")' 2>/dev/null)
    if [ -z "$rp_entry" ]; then
      echo "     route pins: $rp_host - CANNOT READ its build-id.json, so this publish cannot say which entry its routes should bake"
      continue
    fi
    rp_ok=0; rp_bad=""; rp_unread=""
    for r in $rp_routes; do
      body=$(curl -fsS --max-time 20 "$rp_base$r" 2>/dev/null) || { rp_unread="$rp_unread $r"; continue; }
      baked=$(printf '%s' "$body" | grep -o 'assets/index-[A-Za-z0-9_-]*\.js' | head -1)
      if [ -z "$baked" ]; then rp_unread="$rp_unread $r(no entry)"; continue; fi
      if [ "$baked" = "$rp_entry" ]; then rp_ok=$((rp_ok + 1)); else rp_bad="$rp_bad $r($baked)"; fi
    done
    if [ -n "$rp_bad" ]; then
      echo "     route pins: $rp_host - RED, $rp_ok route(s) bake $rp_entry (its own build), these bake an older one:$rp_bad"
    else
      echo "     route pins: $rp_host - $rp_ok route(s) bake $rp_entry, the entry its own build made${rp_unread:+ (unreadable:$rp_unread)}"
    fi
  done
}
# <<< report-route-pins
report_route_pins
MAIN_TIP=$(git -C "$TREE" ls-remote "$URL" refs/heads/main 2>/dev/null | cut -c1-9)
CF_TIP=$(git -C /downloads/root-tree ls-remote "$URL" refs/heads/cf-root 2>/dev/null | cut -c1-9)
echo "PUBLISH COMPLETE: source ${SRC:-unknown} - main ${MAIN_TIP:-UNKNOWN}, cf-root ${CF_TIP:-UNKNOWN}"
if [ -z "$MAIN_TIP" ] || [ -z "$CF_TIP" ]; then
  echo "STOPPED: a tree tip could not be read, so this publish cannot say what it moved." >&2
  exit 1
fi
# <<< ledger-publish-rows
# The ledger's FIRST moment. What this publish knows - source, cf-root commit and its time, the build
# it stamped, the tree's bank totals, the clock - appended to a pending file the lane folds into
# guardian/deploy-ledger.jsonl on source with the served half, which is written from a reading the
# lane takes and never from anything here. Non-fatal on purpose: a record that can stop a deploy is a
# worse record than a missing row, because a missing row shows up as a difference between publishes
# and a stopped deploy does not.
LEDGER_PENDING=/downloads/.ledger-publish-pending.jsonl
CF_FULL=$(git -C /downloads/root-tree ls-remote "$URL" refs/heads/cf-root 2>/dev/null | cut -f1)
if [ -x /downloads/nightly/ledger-publish-rows.sh ] && [ -n "${SRC:-}" ] && [ -n "$CF_FULL" ]; then
  bash /downloads/nightly/ledger-publish-rows.sh "$SRC" "$CF_FULL" "$DIST" "$TREE" "$LEDGER_PENDING" \
    || echo "WARN the ledger publish row was not written; the publish is unaffected and the row is missing" >&2
else
  echo "WARN the ledger publish row was not attempted: script missing, or the source or cf-root sha unreadable" >&2
fi
# >>> ledger-publish-rows
rm -f "$PUB_STATE"
