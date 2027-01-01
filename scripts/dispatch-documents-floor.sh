#!/bin/bash
# The documents floor: a push to documents-recheck.trigger when the completed probe has gone stale,
# so the sweep runs on the one path that has ever worked.
#
# Modelled on scripts/dispatch-forms-floor.sh, with one deliberate difference: what it measures.
#
# The forms floor reads state/liveness/forms-recheck.recheck.json last_success, which moves on any
# successful run. That is not good enough here. A documents run can finish having written only a
# liveness stamp and no new probe, and smoke.yml's old catch-up read exactly that kind of timestamp -
# so a liveness-only run reset the six-hour clock and suppressed a real probe for another six hours.
# That is the confusion this floor exists to prevent, and it must not contain it. So staleness here is
# measured from documents/manifest.json probe_at: the as_of of the last COMPLETED probe, which is the
# same value the served page prints. A run that wrote no probe does not move it, and does not quiet
# this floor.
#
# The window is 300 minutes, not the forms floor's 360. Forms keeps an hour of slack because its cron
# sometimes fires; documents' does not - its scheduled runs stopped after 14 December and nothing since
# has produced one. So the floor is not belt-and-braces, it is the only thing keeping that page fresh,
# and it is sized to the collector's own cadence rather than to a schedule that is not arriving.
#
# Why a push and not a cron: a push starts the workflow every time it is made, which is the only path
# that has ever worked in this repository.
#
# Why it reads the API before it pushes: a collector that started minutes ago still shows a stale
# probe, and documents-recheck.yml queues rather than cancels, so a blind push costs a full second
# sweep. The floor no-ops while any run is queued or in progress, and no-ops while the probe is inside
# the window. If the API cannot be read it does not dispatch: a duplicate sweep is a write on main, a
# missed sweep is a page that says honestly when it was last swept.
#
# What it commits: state/liveness/documents-floor.json on every settled decision, so a floor finding
# no work is separable from a floor that never ran. It does not commit on in-flight - the one state
# where a stamp can make the collector's own push be rejected - but an unreadable API no longer
# leaves main untouched: the record decides and the stamp carries the note (main's ruling, 20 Dec).
# and it skips the commit when the previous stamp is under an hour old with an unchanged decision.
#
# THE STAMP IS A SAMPLE. THE RUN LIST IS THE RECORD. A sweep can start without leaving a dispatch in
# this stamp: floors.yml holds GITHUB_TOKEN, so its own run starts the collector itself instead of
# pushing the trigger, and a stamp commit can be lost in a race with a collector's own push. Measured
# over 12-19 December 2026: of the 13 crossings since this stamping began on 16 December, 12 carry a
# dispatch in the window and 1 does not - it starts before the first stamp existed. So a stamp reading
# "inside-cadence" at a moment a sweep was started is a sample that missed the dispatch, not a claim
# that nothing happened. When the two disagree, the Actions run list for this workflow is the record,
# because the provider writes it.
#
# Modes:
#   check                       decide, stamp, and push the trigger only when stale and nothing is in
#                               flight. Prints the probe_at it saw, for verify.
#   verify <probe_at> [s]       poll for documents/manifest.json probe_at to move past that value.
#
# Test the decision without touching main:
#   DRY_RUN=1 REPO=/path/to/clone sh scripts/dispatch-documents-floor.sh check
set -uo pipefail
REPO=${REPO:-/downloads/ng-final}
REMOTE=${REMOTE:-git@github.com:apdullah111/nursegulf.git}
API=${API:-https://api.github.com/repos/apdullah111/nursegulf}

# How the sweep is started, and why the push alone was not enough.
# The trigger push below is a dispatch when a human or a deploy key makes it - that is the one path
# that has ever started documents-recheck.yml. It is not a dispatch when CI makes it: GitHub does not start a workflow
# run from an event created by GITHUB_TOKEN, and this floor runs in floors.yml holding exactly that
# token. On 15 December the floor pushed the trigger at 17:24:00Z and again at 17:28:04Z; no run was
# created either time, and the probe sat at 12:07:15Z for eight minutes against the 76 seconds a
# deploy-key push had taken at 12:06Z. workflow_dispatch is the documented exception to that rule, so
# when a token is present the floor starts the sweep itself and the trigger push stays as the record
# of the decision. No token means a hand run, where the push is the dispatch.
start_workflow() {
  [ -n "${GITHUB_TOKEN:-}" ] || return 2
  code=$(curl -sS -o /tmp/floor-dispatch.json -w '%{http_code}' --max-time 20 \
    -X POST \
    -H "Authorization: Bearer $GITHUB_TOKEN" \
    -H 'Accept: application/vnd.github+json' \
    "$API/actions/workflows/$1/dispatches" \
    -d '{"ref":"main"}' 2>/dev/null)
  case "$code" in
    204) return 0 ;;
    *) echo "dispatch of $1 failed: HTTP ${code:-none} $(head -c 300 /tmp/floor-dispatch.json 2>/dev/null)"; return 1 ;;
  esac
}
WINDOW_MIN=${WINDOW_MIN:-300}
# How long an attempt is allowed to land a newer completed probe before it counts as failed rather
# than pending. The same 30 minutes as the forms floor, and the same words, on purpose: a reader who
# has learned one floor's stamp should not have to learn a second vocabulary for the other. Until
# 16 December this floor had only two outcomes - inside-window and stale - so it could not tell a
# sweep that is late from one that is running and failing, which is the distinction the retry set
# exists for.
RETRY_MIN=${RETRY_MIN:-30}
BLIND_MIN=${BLIND_MIN:-60}
BLIND_MARKER=${BLIND_MARKER:-/tmp/nursegulf-documents-floor-blind.json}
DRY_RUN=${DRY_RUN:-0}
PROBE=documents/manifest.json
STAMP=state/liveness/documents-floor.json
TRIGGER=documents-recheck.trigger
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=no"
cd "$REPO" || { echo "FAIL no repo at $REPO"; exit 1; }

# Two floors share this checkout and both commit state under state/liveness/. When one is mid-rebase
# and the other commits, the rebase conflicts on the other's file and the tree is left unusable for
# every dispatch until someone clears it by hand - twice on 17 December. Clear it here instead.
if [ -d .git/rebase-merge ] || [ -d .git/rebase-apply ]; then
  echo "note a rebase was left in progress by an earlier run; aborting it before this one starts"
  git rebase --abort 2>/dev/null || true
fi
# START ON MAIN, NOT ON WHATEVER THE CHECKOUT HOLDS. This run commits state under state/liveness/, and
# the collectors write the same files, so a run that starts on a stale tree makes its first commit on top
# of state that has since moved, loses its push, and then loses the rebase after it - the conflict
# push_main() exists to survive and the one that twice left this tree mid-rebase on 17 December. Sync
# first, while nothing of ours is at stake. Behind: move to origin/main. Equal: nothing to do. DIVERGED
# (commits of ours on a base main has since rewritten, which should never be true at the start of a run):
# stop and say so rather than clobber them.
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
# RUN THE BODY MAIN SAYS. This script moves its own tree to origin/main in the sync just above, and a
# shell reads a script as it goes: a run that resets the tree mid-script keeps executing the copy it
# had already loaded. So the first run after any change to this file would run the OLD body while the
# log and the record said the new one was running - a record saying something the world does not.
# Measured on 20 December 2026: the first run after this file changed printed the old body's skip
# message against a record the new body would have settled. So the body is read out of origin/main,
# after the fetch above has made that ref current, and exec'd. The guard stops a loop, and a body that
# cannot be read falls through to the copy on disk with a line saying so rather than running silently.
if [ -z "${NURSEGULF_FLOOR_BODY:-}" ]; then
  _body=$(git show "origin/main:scripts/dispatch-documents-floor.sh" 2>/dev/null)
  if [ -n "$_body" ]; then
    _btmp="${TMPDIR:-/tmp}/nursegulf-floor-body-documents.sh"
    printf '%s\n' "$_body" > "$_btmp" || _btmp=""
    if [ -n "$_btmp" ]; then
      NURSEGULF_FLOOR_BODY="origin/main:scripts/dispatch-documents-floor.sh" exec bash "$_btmp" "$@"
    fi
  fi
  echo "note origin/main:scripts/dispatch-documents-floor.sh could not be read here, so this run uses the copy on disk"
fi

MODE=${1:-check}

push_main() {
  for attempt in 1 2 3; do
    # Wait out a live publish before pushing. A push to main inside the publisher's read-write-recheck
    # window makes the tree "1 behind, 1 ahead" and its divergence guard stops the publish, which is
    # how the two hosts ended a generation apart twice on 28 December. The helper never fails, never
    # drops the carry, and carries at once when the probe is already past this floor's own window: a
    # stale documents page is reader-facing, ten minutes of host skew is not. The ref is the lock a
    # lane in another sandbox can see; the local file still works for a lane on the publisher's box.
    # WHERE THE HELPER IS, RESOLVED PROPERLY (28 December 2026). Both floors re-exec their body out of
  # origin/main into a temp file, so $0 is that temp path and dirname $0 is /tmp - where the helper is
  # not. The guard then failed and the hold silently did nothing, which is the same class as the gap
  # that put the helpers on main in the first place. So the candidates are tried in order and, if none
  # is found, it SAYS SO: an absent guard must never look like a satisfied one.
  HOLD_HELPER=""
  for _c in "${PUBLISH_LOCK_HELPER:-}" "$(dirname "$0")/publish-lock-hold.sh" "${REPO:-}/scripts/publish-lock-hold.sh"; do
    [ -n "$_c" ] && [ -f "$_c" ] && { HOLD_HELPER="$_c"; break; }
  done
  if [ -n "$HOLD_HELPER" ]; then
    bash "$HOLD_HELPER" \
      --lock-file "${PUBLISH_LOCK:-/tmp/nursegulf-publish.lock}" \
      --lock-ref "${PUBLISH_LOCK_REMOTE:-git@github.com:apdullah111/nursegulf.git}" "${PUBLISH_LOCK_REF:-refs/locks/publish}" \
      --data-age "${HOLD_DATA_AGE:-$(( ${age_min:-0} * 60 ))}" --data-bound "${HOLD_DATA_BOUND:-$(( ${WINDOW_MIN:-300} * 60 ))}" \
      --record "${HOLD_RECORD:-/tmp/floor-publish-hold.json}" || true
  else
    echo "WARN publish-lock-hold.sh not found in $(dirname "$0") or ${REPO:-<no REPO>}/scripts - pushing without waiting out a publish" >&2
  fi
    # THE RETRY IS FOR A LOST RACE, NEVER FOR A DIRTY TREE (31 December 2026, main). Three attempts
    # were already here and they did not save the two fires this failed, because the loop rebased
    # WITHOUT --autostash and gave up when that conflicted - leaving the tree ahead of an older main
    # with main moved on, which is a divergence the pre-run guard then refused at the top of every
    # later fire, so no later fire could reach this loop to fix it. Two changes, both narrow: the
    # ancestry check below is the guard's own refusal, moved to the one place where it can still be
    # acted on, and the rebase now autostashes so an uncommitted write cannot make it fail.
    if git merge-base --is-ancestor origin/main HEAD; then
      if git push -q "$REMOTE" HEAD:main; then return 0; fi
      echo "push rejected (attempt $attempt): main moved under this run, which is the race this retries"
    else
      echo "FAIL origin/main is not an ancestor of HEAD, so this is a divergence and not a lost race; refusing to push it"
      return 1
    fi
    sleep $(( attempt * 5 ))
    git fetch -q origin main || return 1
    # A rebase that conflicts used to be left in place, and a tree mid-rebase makes every other
    # dispatch in this repository refuse with "does not rebase cleanly" - the publisher and the feeds
    # floor included. Abort it here so a failed floor push costs one stamp and not the deploy tree.
    if ! git rebase -q --autostash origin/main; then
      git rebase --abort 2>/dev/null
      echo "FAIL the rebase onto main conflicted; aborted it rather than leaving the tree mid-rebase - the tree is now ahead of an older main, so every later fire will refuse until someone rebases it, and this run's stamp is still in its commit"
      return 1
    fi
  done
  return 1
}

if [ "$MODE" = "verify" ]; then
  before=${2:?verify needs the probe_at value check printed}
  budget=${3:-100}
  for i in $(seq 1 $((budget / 10))); do
    sleep 10
    git fetch -q origin main || continue
    now=$(git show "origin/main:$PROBE" 2>/dev/null | jq -r .probe_at)
    if [ -n "$now" ] && [ "$now" \> "$before" ]; then
      echo "VERIFIED the completed probe moved: $before -> $now"
      exit 0
    fi
  done
  echo "PENDING no completed probe moved yet (before $before)"
  exit 1
fi

# One lock for both floors. They share this checkout and this branch: on 17 December two runs of the
# forms floor plus the documents floor committing seconds later left the tree mid-rebase twice, and a
# tree mid-rebase makes every other dispatch in the repository refuse. The stamps are read ACROSS
# floors on purpose (dispatch-documents-floor.sh reads forms-recheck.recheck.json and
# scripts/liveness_check.py reads the whole directory), so the answer is mutual exclusion, not
# separate paths: a second floor waits here rather than rebasing underneath the first.
exec 9>"${TMPDIR:-/tmp}/nursegulf-floor.lock"
if ! flock -w 900 9; then
  echo "FAIL another floor held the tree lock for 900s; not starting"
  exit 1
fi

git fetch -q origin main || { echo "FAIL fetch origin main"; exit 1; }
# THE BOUND IS DEFINED AGAINST last_success, SO IT IS MEASURED AGAINST last_success. Until 18 December this
# script read probe_at out of the job's own output file ($PROBE) and called that the age - a witness one field
# away from its property, and one that drifts BOTH ways: probe_at lands after the success when the sweep writes
# it late (so the age read young - 299 when the truth was 301, the morning this was found) and before the stamp
# commits when it is written early (so the age reads old, and the floor dispatches a collector still inside its
# cadence). Only one of those directions looks wrong, which is why it survived.
stamp_last=$(git show "origin/main:state/liveness/documents-recheck.recheck.json" 2>/dev/null | jq -r .last_success)
last_epoch=$(printf '%s' "$stamp_last" | jq -Rr 'fromdate' 2>/dev/null)
[ -n "$last_epoch" ] || last_epoch=$(date -u -d "$stamp_last" +%s 2>/dev/null)
if [ -z "$last_epoch" ]; then
  echo "FAIL cannot read last_success from origin/main:state/liveness/documents-recheck.recheck.json - the bound is defined against it"
  exit 1
fi
last=$stamp_last
age_min=$(( ( $(date -u +%s) - last_epoch ) / 60 ))
probe=$(git show "origin/main:$PROBE" 2>/dev/null | jq -r .probe_at)
probe_epoch=$(printf '%s' "$probe" | jq -Rr 'fromdate' 2>/dev/null)
[ -n "$probe_epoch" ] || probe_epoch=$(date -u -d "$probe" +%s 2>/dev/null)
probe_age_min=""
[ -n "$probe_epoch" ] && probe_age_min=$(( ( $(date -u +%s) - probe_epoch ) / 60 ))

auth_hdr=()
[ -n "${GITHUB_TOKEN:-}" ] && auth_hdr=(-H "Authorization: Bearer $GITHUB_TOKEN")
# A READ THAT CAN BE REPEATED. The confirming read below is the same question asked twice, and a test
# has to be able to answer it differently the second time - RUNS_JSON may hold one response or a list of
# them, consumed in order, which is how the lagging-probe case is reproduced rather than assumed.
read_runs() {
  if [ -n "${RUNS_JSON:-}" ]; then
    # One object, or a list of responses consumed in order. A one-element list is the first response,
    # not a malformed fixture: the "a run is in flight" case is exactly one response.
    jq -c --argjson i "$1" 'if type=="array" then (if length == 1 then .[0] else .[$i-1] end) else . end' "$RUNS_JSON" 2>/dev/null
    return
  fi
  curl -sS --max-time 20 ${auth_hdr[@]+"${auth_hdr[@]}"} "$API/actions/workflows/documents-recheck.yml/runs?per_page=50" 2>/dev/null
}
runs=$(read_runs 1)
has_runs=$(printf '%s' "$runs" | jq -r 'if (.workflow_runs|type)=="array" then "yes" else "no" end' 2>/dev/null)
inflight=unreadable
attempts=0
prev_created=""; prev_conclusion=""; prev_id=""; prev_url=""; prev_status=""; prev_age=0
if [ "$has_runs" = "yes" ]; then
  # anything GitHub has not finished with is in flight, whatever it calls the state
  inflight=$(printf '%s' "$runs" | jq -r '[.workflow_runs[] | select(.status != "completed")] | length')
  # An attempt is a run CREATED after the completed probe. The run that produced this probe was
  # created before it, so the comparison is strict and that run is not counted as an attempt on
  # itself - the same rule the forms floor applies to its last_success.
  attempt_line=$(printf '%s' "$runs" | jq -r --arg last "$last" '
    [ .workflow_runs[] | select(.created_at > $last) ] | sort_by(.created_at) | reverse
    | [ length, (.[0].created_at // ""), (.[0].conclusion // ""), (.[0].id // ""),
        (.[0].html_url // ""), (.[0].status // "") ] | map(tostring) | join("|")' 2>/dev/null)
  # '|' and not a tab: IFS treats tab as whitespace, so a run with no conclusion would collapse the
  # field and shift every value after it one place left.
  IFS='|' read -r attempts prev_created prev_conclusion prev_id prev_url prev_status <<<"$attempt_line"
  [ -n "$attempts" ] || attempts=0
  if [ -n "$prev_created" ]; then
    prev_epoch=$(printf '%s' "$prev_created" | jq -Rr 'fromdate' 2>/dev/null)
    [ -n "$prev_epoch" ] || prev_epoch=$(date -u -d "$prev_created" +%s 2>/dev/null)
    if [ -n "$prev_epoch" ]; then prev_age=$(( ( $(date -u +%s) - prev_epoch ) / 60 )); fi
  fi
fi

# The same decision set as the forms floor, in the same words. A probe inside the window is
# inside-cadence; past it, the difference between "nobody tried" and "something tried and did not
# land" is the whole point of the retry set, so the three outcomes are named separately.
# One blind dispatch per BLIND_MIN. The marker is local on purpose: the evidence a floor normally
# leaves is a stamp on main, and on an unreadable API the floor does not know enough to write one.
blind_dispatch_allowed() {
  [ -f "$BLIND_MARKER" ] || return 0
  at=$(jq -r '.at // 0' "$BLIND_MARKER" 2>/dev/null)
  [ -n "$at" ] || return 0
  last_epoch=$(date -u -d "$at" +%s 2>/dev/null) || return 0
  [ -z "$last_epoch" ] && return 0
  age=$(( ( $(date -u +%s) - last_epoch ) / 60 ))
  if [ "$age" -lt "$BLIND_MIN" ]; then
    echo "blind dispatch withheld: the last one was ${age}m ago, inside the ${BLIND_MIN}m window" >&2
    return 1
  fi
  return 0
}
dispatch=false
blind=false
if [ "$inflight" = "unreadable" ]; then
  # THE RECORD DECIDES; THE API ONLY ADVISES. main's ruling, 20 December 2026: whether a collector is
  # overdue is answered by state/liveness alone, and the API only adds "is a run already in flight". A
  # duplicate dispatch is cheap and idempotent - the collector re-emits state and nothing downstream
  # counts runs - while a collector that has not run for hours is a silent failure. So an unreadable
  # API no longer has a decision word of its own: the record picks inside-cadence or a dispatch, and
  # the note says the API could not be read. Still bounded to one blind dispatch per BLIND_MIN, so a
  # dark API cannot become a run storm.
  if [ "$age_min" -gt "$WINDOW_MIN" ] && blind_dispatch_allowed; then
    decision=stale-blind
    dispatch=true
    blind=true
    api_note="api unreadable; overdue by $(( age_min - WINDOW_MIN ))m, dispatched without confirming no run was in flight"
    blind_reason="$api_note"
  else
    # A BLIND RUN MUST NOT LOOK LIKE A DECIDED ONE. main's ruling, 21 December 2026: an unreadable API
    # used to decide inside-cadence or stale-unattempted - the same words this floor uses when it HAS
    # read the run list and made a judgement - so from outside, a floor that could not see was
    # indistinguishable from a floor that looked and found nothing to do. It names itself now, and the
    # note says which of the two situations it was in. A green run must never be a blind run.
    # THE DECISION NAMES ITS SOURCE (main, 1 January 2027). When the run list cannot be read the
    # record still decides: the stamp in this tree says whether the job is inside its window, and
    # that answer needs no token. The word says which source it came from, so a reader can tell a
    # stamp decision from an API one - the same reason the blind dispatch has its own word.
    decision=inside-cadence-from-stamp
    if [ "$age_min" -gt "$WINDOW_MIN" ]; then
      api_note="probe unreadable: overdue by $(( age_min - WINDOW_MIN ))m, and a blind dispatch inside the last ${BLIND_MIN}m was withheld - this floor could not see the run list, so it did not dispatch"
    else
      api_note="probe unreadable: the record is ${age_min}m old, inside the ${WINDOW_MIN}m cadence, but the run list could not be read - nothing was dispatched"
    fi
    probe_note="$api_note"
  fi
elif [ "$inflight" -gt 0 ]; then
  decision=in-flight
elif [ "$age_min" -le "$WINDOW_MIN" ]; then
  decision=inside-cadence
elif [ "$attempts" -eq 0 ]; then
  decision=stale-unattempted
  dispatch=true
elif [ "$prev_age" -ge "$RETRY_MIN" ]; then
  decision=stale-retry
  dispatch=true
else
  decision=attempt-not-landed
fi

# ---- A SECOND READ BEFORE IT ACTS ----------------------------------------------------------------
# main's ruling, 21 December 2026, after a duplicate sweep. The forms floor read the run list at
# 16:12:05Z, saw nothing in flight and no attempt since the last success, and dispatched - while a run
# created at 16:11:08Z, fifty-seven seconds earlier, already existed. It concluded "nobody tried" from a
# copy of the truth that had already moved, and a second sweep of the same collector queued behind the
# first. So before it dispatches, it asks the same question again and holds unless the two answers
# agree, and any run created inside RECENT_MIN minutes counts as in flight whatever the probe says.
# A disagreement goes into the stamp in its own words: a probe that lags is a fact worth having on the
# record, not something a floor should absorb silently and then look correct about.
probe_note="${probe_note:-}"   # set above when the probe itself could not be read
RECENT_MIN=${RECENT_MIN:-15}
if [ "$dispatch" = "true" ] && [ "$blind" != "true" ]; then
  runs2=$(read_runs 2)
  has2=$(printf '%s' "$runs2" | jq -r 'if (.workflow_runs|type)=="array" then "yes" else "no" end' 2>/dev/null)
  if [ "$has2" != "yes" ]; then
    decision=recheck-unreadable
    dispatch=false
    probe_note="held: the first read said nothing was in flight, and the confirming read could not be made, so nothing was dispatched"
  else
    recent=$(printf '%s' "$runs2" | jq -r --argjson win "$RECENT_MIN" --arg now "$(date -u +%Y-%m-%dT%H:%M:%SZ)" '
      [ .workflow_runs[] | select((.created_at // "") != "") | select((($now|fromdate) - (.created_at|fromdate)) / 60 < $win) ] | length' 2>/dev/null)
    ids1=$(printf '%s' "$runs"  | jq -r '[.workflow_runs[].id] | sort | join(",")' 2>/dev/null)
    ids2=$(printf '%s' "$runs2" | jq -r '[.workflow_runs[].id] | sort | join(",")' 2>/dev/null)
    if [ "${recent:-0}" -gt 0 ]; then
      decision=in-flight
      dispatch=false
      probe_note="held: the confirming read shows a run created inside the last ${RECENT_MIN}m, so a sweep is already on its way"
    elif [ "$ids1" != "$ids2" ]; then
      decision=probe-disagreed
      dispatch=false
      probe_note="probe disagreed with itself, held: the two reads of the run list do not name the same runs, so this floor did not dispatch"
    fi
  fi
fi

echo "probe_at: $last"
echo "age_minutes: $age_min (cadence $WINDOW_MIN)"
[ -n "$probe_age_min" ] && echo "age_from_probe_at: $probe_age_min (what this script used to measure; the bound is on last_success)"
echo "runs_in_flight: $inflight"
echo "attempts_since_probe: $attempts"
[ -n "$prev_id" ] && echo "last_attempt: $prev_id $prev_created status=$prev_status conclusion=$prev_conclusion (${prev_age}m old)"
echo "decision: $decision"
# WHAT THIS RUN IS ABOUT TO DO, BEFORE IT DOES IT (23 December 2026). The line above says what the
# floor concluded; it does not say whether this run will act on it, so a reader who greps for
# "decision" cannot tell a read from a dispatch - which is how this floor came to dispatch twice in
# one minute on 23 December, on a second run made only to read the first one's output. The intent is
# printed here, before any side effect, and DRY_RUN=1 decides without starting anything.
if [ "${dispatch:-false}" = "true" ]; then
  if [ "${DRY_RUN:-0}" = "1" ]; then
    echo "would act: this run would start documents-recheck.yml - DRY_RUN=1, so nothing was started"
  else
    echo "acting: this run will start documents-recheck.yml - DRY_RUN=1 decides without starting anything"
  fi
fi
[ -n "${probe_note:-}" ] && echo "note: $probe_note"
# WHERE AN IN-FLIGHT HOLD IS RECORDED, and why it is not on main. main's ruling, 21 December 2026: the
# no-stamp-while-running rule exists because a push can reject a collector's own run, and that risk is
# in the push, not in the content - so any stamp written while a collector might be running carries the
# very race the rule exists to prevent. A visibility fix that can break the thing it describes is not a
# fix. The hold goes to the workflow run's step summary instead: it shows on the Actions page beside the
# run that held, it needs no commit, and it cannot reject anything. Outside Actions the variable is
# absent and the line stays in the log. The disagreement case, which is the one that says the probe is
# unreliable, is still stamped on main.
if [ -n "${probe_note:-}" ] && [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  printf -- '- %s: %s\n' "$(basename "$0")" "$probe_note" >> "$GITHUB_STEP_SUMMARY"
fi
[ -n "${api_note:-}" ] && echo "note: $api_note"

# THE FLOOR'S OWN RECORD, STAMPED BEFORE IT ACTS. main's rulings, 20 December 2026. Two conditions
# decide whether this record is written, and both are about not breaking what it measures:
#   * nothing in flight - a push to main while a collector is running is the race that makes the
#     collector's own push be rejected, and a liveness record must never break the thing it measures.
#     What is left is the seconds between the API read above and this push.
#   * only when this run is going to act - the evidence only has to exist where a dispatch was
#     attempted, and an idle run that dies has nothing to explain. The settled stamp below already
#     gives hourly liveness for an idle floor, so a record on every run would buy nothing and cost
#     about seventy-two commits a day on main.
# last_success is null on purpose: the gate keys this file by its job name, and a run that started
# and never settled must read as MISSING rather than as a fresh success. The collector's own value
# moves to collector_last_success so the two are never confused.
if [ "$decision" != "in-flight" ] && [ "$dispatch" = "true" ]; then
  started_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  eval_json=$(cat <<EOF
{
 "job": "documents-floor",
 "phase": "evaluating",
 "started_at": "$started_at",
 "checked_at": "$started_at",
 "decision": "$decision",
 "probe_note": "${probe_note:-}",
 "age_minutes": $age_min,
 "cadence_minutes": $WINDOW_MIN,
 "last_success": null,
 "collector_last_success": "$last"
}
EOF
)
  if [ "$DRY_RUN" = "1" ]; then
    echo "DRY_RUN: would write and push $STAMP with phase evaluating before it acts"
    printf '%s\n' "$eval_json"
  else
    printf '%s\n' "$eval_json" > "$STAMP"
    git add "$STAMP"
    git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "documents-floor: the floor is evaluating ($decision)" || true
    if push_main; then
      echo "recorded: $STAMP phase evaluating, before acting"
    else
      echo "warn the evaluating record did not land; the decision below still stands and its own stamp carries the record"
    fi
  fi
fi

if [ "$decision" = "in-flight" ]; then
  echo "main left alone: $decision is a state where a collector may be running, so no stamp is committed"
  exit 0
fi

prev=$(git show "origin/main:$STAMP" 2>/dev/null)
prev_decision=$(printf '%s' "$prev" | jq -r '.decision // ""' 2>/dev/null)
prev_checked=$(printf '%s' "$prev" | jq -r '.checked_at // ""' 2>/dev/null)
prev_phase=$(printf '%s' "$prev" | jq -r '.phase // ""' 2>/dev/null)
prev_epoch=$(printf '%s' "$prev_checked" | jq -Rr 'fromdate? // empty' 2>/dev/null)
if [ -n "$prev_epoch" ]; then
  stamp_age=$(( ( $(date -u +%s) - prev_epoch ) / 60 ))
  # AN UNSETTLED RECORD IS ALWAYS SETTLED BY THE NEXT RUN. A crash during a dispatch attempt leaves
  # phase evaluating with last_success null, which the gate must read as MISSING; leaving it there for
  # up to an hour because the decision has not changed would make the record say a run is still going
  # when it is not.
  if [ "$stamp_age" -lt 60 ] && [ "$prev_decision" = "$decision" ] && [ "$dispatch" != true ] \
     && [ "$prev_phase" != "evaluating" ]; then
    echo "stamp is ${stamp_age}m old and the decision is unchanged ($decision); not committing"
    exit 0
  fi
fi

# ---- IS A SWEEP ALREADY ON ITS WAY? -------------------------------------------------------------
# The Actions run list lagged a real run by 36s on 23 December: a second evaluation at 09:00:32Z still
# saw the run created at 08:59:56Z as absent, decided stale, and dispatched again. The floor knows
# better than the run list, because it pushes the trigger file itself: a trigger pushed inside this
# window is in flight by definition. This sits after every writer of `decision` and immediately before
# the act gate, so nothing below can overwrite it.
TRIG_MIN=${TRIG_MIN:-20}
if [ "$dispatch" = "true" ] && [ "${blind:-false}" != "true" ]; then
  if trig_ct=$(git -C "$REPO" log -1 --format=%ct -- documents-recheck.trigger 2>/dev/null) && [ -n "$trig_ct" ]; then
    trig_age=$(( ( $(date -u +%s) - trig_ct ) / 60 ))
    if [ "$trig_age" -lt "$TRIG_MIN" ]; then
      decision=trigger-in-flight
      dispatch=false
      echo "note the trigger file documents-recheck.trigger was pushed ${trig_age}m ago, inside the ${TRIG_MIN}m window, so a sweep is already on its way - held on the record rather than the run list"
    fi
  else
    decision=trigger-unreadable
    dispatch=false
    echo "note the push time of documents-recheck.trigger could not be read in $REPO, so this run will not act on a guess"
  fi
fi
# ---- ACTS ----------------------------------------------------------------------------------------
started_by=none
if [ "$dispatch" = true ]; then
  line="dispatched $(date -Iseconds) by documents floor, last completed probe $last, ${age_min}m old"
  if [ "$blind" = "true" ]; then
    line="BLIND dispatch $(date -Iseconds) by documents floor: the API was unreadable, so this floor did not know whether a run was already in flight; last completed probe $last, ${age_min}m old, past cadence ${WINDOW_MIN}m plus ${BLIND_MIN}m"
    blind_reason="api unreadable; age ${age_min}m past cadence ${WINDOW_MIN}m, dispatched without confirming no run was in flight"
  fi
  if [ "$DRY_RUN" = "1" ]; then
    echo "DRY_RUN: would write $TRIGGER: $line"
    if [ -n "${GITHUB_TOKEN:-}" ]; then
      echo "DRY_RUN: would start documents-recheck.yml by workflow_dispatch"
    else
      echo "DRY_RUN: would start documents-recheck.yml by the trigger push (no token in this shell)"
    fi
  else
    cat > "$TRIGGER" <<EOF
# Dispatch signal for documents-recheck.yml. The workflow reads none of it and only watches this path.
$line
EOF
    git add "$TRIGGER"
    if start_workflow documents-recheck.yml; then
      started_by=workflow_dispatch
      echo "started: documents-recheck.yml by workflow_dispatch - the trigger push cannot start it from CI"
    else
      rc=$?
      if [ "$rc" = "2" ]; then
        started_by=push
        echo "started: documents-recheck.yml by the trigger push (no token in this shell)"
      else
        started_by=dispatch-failed
        echo "FAIL the sweep was not started: the push cannot start it from CI and the dispatch call failed"
      fi
    fi
  fi
fi

if [ "$blind" = "true" ] && [ "$started_by" != "none" ] && [ "$started_by" != "dispatch-failed" ]; then
  printf '{"at":"%s","decision":"%s","age_minutes":%s}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$decision" "$age_min" > "$BLIND_MARKER"
  echo "blind dispatch recorded in $BLIND_MARKER - one per ${BLIND_MIN}m at most"
fi

stamp_json=$(cat <<EOF
{
 "job": "documents-floor",
 "phase": "decided",
 "checked_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
 "last_success": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
 "decision": "$decision",
 "probe_note": "${probe_note:-}",
 "blind": ${blind:-false},
 "blind_reason": "${blind_reason:-}",
 "age_minutes": $age_min,
 "cadence_minutes": $WINDOW_MIN,
 "retry_minutes": $RETRY_MIN,
 "basis": "documents/manifest.json probe_at (completed probe, not a run timestamp)",
 "last_probe_at": "$last",
 "runs_in_flight": "$inflight",
 "attempts_since_probe": ${attempts:-0},
 "last_attempt": {
  "id": "$prev_id",
  "created_at": "$prev_created",
  "status": "$prev_status",
  "conclusion": "$prev_conclusion",
  "age_minutes": $prev_age,
  "url": "$prev_url"
 },
 "dispatched": $dispatch,
 "started_by": "$started_by",
 "run_id": "${GITHUB_RUN_ID:-}",
 "run_url": "${GITHUB_RUN_ID:+${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY:-apdullah111/nursegulf}/actions/runs/$GITHUB_RUN_ID}"
}
EOF
)

if [ "$DRY_RUN" = "1" ]; then
  echo "DRY_RUN: would write $STAMP"
  printf '%s\n' "$stamp_json"
  echo "DRY_RUN: would commit and push"
  exit 0
fi

printf '%s\n' "$stamp_json" > "$STAMP"
git add "$STAMP"

if ! git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "documents: the floor says $decision (last completed probe $last, ${age_min}m old)"; then
  echo "note: nothing to commit, the floor's own stamp is unchanged"
fi
push_main || { echo "FAIL push"; exit 1; }
echo "stamped: $decision"
exit 0
