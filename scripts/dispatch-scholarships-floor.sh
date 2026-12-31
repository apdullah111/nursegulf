#!/bin/bash
# The scholarships feed floor: start feeds-refresh.yml when the scholarships feed's own stamp has gone
# stale, so the feed does not depend on a cron that drops its slots or on a push happening to arrive.
#
# WHY IT EXISTS, in measurements rather than principle.
#
# The cron in feeds-refresh.yml is `29 */5 * * *` and GitHub does not deliver it. From the Actions API on
# 23 December 2026, the gaps between consecutive schedule-triggered fires of this workflow since 18
# December were 5.8, 9.9, 7.7, 6.2, 10.3, 8.0, 6.3, 13.8, 6.4, 10.6 and 8.1 hours - two fires in a day
# against 4.8 slots. That is the high-frequency line being dropped, which floors.yml already documents
# for its own hourly line, and it is not a branch, a permission or a disabled workflow: main is the
# default branch, the schedule block is on it, and the workflow's state is active.
#
# The feed itself did not go stale over that window, and it is worth saying why, because the answer is
# the reason this floor is needed at all: refreshes kept arriving from pushes and from hand dispatches,
# not from the cron. Across the 118 intervals between successful scholarships sweeps recorded in
# state/liveness/feeds-refresh.refresh-scholarships.json from 17 December to 23 December, the median
# interval was 0.72 hours and the longest was 5.42 hours. So the feed was fresh by luck of traffic, and
# a night with no pushes has nothing behind it but a cron that misses.
#
# WHAT ALREADY COVERS IT, AND WHY THAT IS NOT ENOUGH. The sweep writes its own cadence stamp with
# stale_after_minutes 720, and scripts/liveness_check.py and scripts/liveness_gate.py read it: the feed
# would have gone LATE at twelve hours. That is a signal, not a repair - LATE names the feed as stale and
# then waits for someone to act. It also fires a long way past anything normal: the longest interval this
# feed has ever had is 5.4 hours.
#
# THE WINDOW IS 600 MINUTES, and the number comes from that distribution rather than from taste. Ten
# hours is 1.8x the longest interval in 118 samples, so a Tuesday never trips it, and it is below the
# stamp's own 720-minute LATE bound, so this floor acts first and LATE stays the backstop for the case
# where the floor itself is not running. A dispatch therefore happens before the feed is named stale
# rather than after, which is the point: the gate should never be the first thing to notice.
#
# ONE STALE EPISODE, ONE DISPATCH. After dispatching, the floor does not dispatch again while a run
# created after the last success is younger than RETRY_MIN (240 minutes) - it stamps
# attempt-not-landed and waits. The episode ends when the probe moves, and only then can a new one start.
#
# THE STAMP IS WRITTEN ON EVERY SETTLED DECISION, including inside-cadence, because a floor whose stamp
# only appears when it acts is indistinguishable from a floor that never ran. It is not written while a
# run is in flight: a push during a collector's own run can reject it, and a visibility fix that can
# break the thing it describes is not a fix. That hold is recorded in the step summary instead.
#
# THE STAMP IS A SAMPLE. THE RUN LIST IS THE RECORD, for the same reason the other floors carry: a sweep
# can be started by this floor, by the cron, by a publish, or by a hand push, and only the provider's run
# list sees all four.
#
# Modes:
#   check                       decide, stamp, and dispatch only when stale and nothing is in flight.
#   verify <last_success> [s]   poll for the probe's last_success to move past that value.
#
# Test the decision without touching main:
#   DRY_RUN=1 REPO=/path/to/clone bash scripts/dispatch-scholarships-floor.sh check
set -uo pipefail
REPO=${REPO:-/downloads/ng-final}
REMOTE=${REMOTE:-git@github.com:apdullah111/nursegulf.git}
API=${API:-https://api.github.com/repos/apdullah111/nursegulf}
WORKFLOW=${WORKFLOW:-feeds-refresh.yml}
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=no"

# GitHub does not start a workflow run from an event created by GITHUB_TOKEN, so inside floors.yml the
# trigger push is only the record of the decision and workflow_dispatch is what actually starts the run.
# No token means a hand run, where the push is the dispatch.
start_workflow() {
  [ -n "${GITHUB_TOKEN:-}" ] || return 2
  code=$(curl -sS -o /tmp/scholarships-floor-dispatch.json -w '%{http_code}' --max-time 20 \
    -X POST \
    -H "Authorization: Bearer $GITHUB_TOKEN" \
    -H 'Accept: application/vnd.github+json' \
    "$API/actions/workflows/$1/dispatches" \
    -d '{"ref":"main"}' 2>/dev/null)
  case "$code" in
    204) return 0 ;;
    *) echo "dispatch of $1 failed: HTTP ${code:-none} $(head -c 300 /tmp/scholarships-floor-dispatch.json 2>/dev/null)"; return 1 ;;
  esac
}

WINDOW_MIN=${WINDOW_MIN:-600}
RETRY_MIN=${RETRY_MIN:-240}
BLIND_MIN=${BLIND_MIN:-60}
RECENT_MIN=${RECENT_MIN:-15}
BLIND_MARKER=${BLIND_MARKER:-/tmp/nursegulf-scholarships-floor-blind.json}
DRY_RUN=${DRY_RUN:-0}
PROBE=state/liveness/feeds-refresh.refresh-scholarships.json
STAMP=state/liveness/scholarships-floor.json
TRIGGER=feeds-refresh.trigger

cd "$REPO" || { echo "FAIL no repo at $REPO"; exit 1; }

# Three floors share this checkout and all commit state under state/liveness/. A tree left mid-rebase by
# one makes every dispatch in the repository refuse, so clear it here before this run starts.
if [ -d .git/rebase-merge ] || [ -d .git/rebase-apply ]; then
  echo "note a rebase was left in progress by an earlier run; aborting it before this one starts"
  git rebase --abort 2>/dev/null || true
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

# Run the body main says. A shell reads a script as it goes, so a run that resets this tree mid-script
# keeps executing the copy it had already loaded. Read it out of origin/main after the fetch above.
if [ -z "${NURSEGULF_FLOOR_BODY:-}" ]; then
  _body=$(git show "origin/main:scripts/dispatch-scholarships-floor.sh" 2>/dev/null)
  if [ -n "$_body" ]; then
    _btmp="${TMPDIR:-/tmp}/nursegulf-floor-body-scholarships.sh"
    printf '%s\n' "$_body" > "$_btmp" || _btmp=""
    if [ -n "$_btmp" ]; then
      NURSEGULF_FLOOR_BODY="origin/main:scripts/dispatch-scholarships-floor.sh" exec bash "$_btmp" "$@"
    fi
  fi
  echo "note origin/main:scripts/dispatch-scholarships-floor.sh could not be read here, so this run uses the copy on disk"
fi

MODE=${1:-check}

push_main() {
  # WAIT OUT A PUBLISH BEFORE WRITING TO MAIN (main, 28 December 2026). A floor push that lands inside
  # a publish's read-write-check window diverges main and the publisher stops rather than merging; that
  # happened twice today. This waits while a publish is live - by the ref the publisher writes, which
  # any sandbox can read - never drops the carry, ignores a stale lock, and lets a feed already past
  # its own staleness bound go first. scripts/publish-lock-hold.sh carries the rules.
  if [ -f "$(dirname "$0")/publish-lock-hold.sh" ]; then
    bash "$(dirname "$0")/publish-lock-hold.sh" \
      --lock-file "${PUBLISH_LOCK:-/tmp/nursegulf-publish.lock}" \
      --lock-ref "${PUBLISH_LOCK_REMOTE:-git@github.com:apdullah111/nursegulf.git}" "${PUBLISH_LOCK_REF:-refs/locks/publish}" \
      --max-wait "${HOLD_MAX_WAIT:-180}" --max-age "${HOLD_MAX_AGE:-720}" \
      ${HOLD_DATA_AGE:+--data-age "$HOLD_DATA_AGE"} ${HOLD_DATA_BOUND:+--data-bound "$HOLD_DATA_BOUND"} \
      --record "${HOLD_RECORD:-/tmp/floor-publish-hold.json}" || true
  fi
  for attempt in 1 2 3; do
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
    if ! git rebase -q --autostash origin/main; then
      git rebase --abort 2>/dev/null
      echo "FAIL the rebase onto main conflicted; aborted it rather than leaving the tree mid-rebase - the tree is now ahead of an older main, so every later fire will refuse until someone rebases it, and this run's stamp is still in its commit"
      return 1
    fi
  done
  return 1
}

if [ "$MODE" = "verify" ]; then
  before=${2:?verify needs the last_success value check printed}
  budget=${3:-100}
  for i in $(seq 1 $((budget / 10))); do
    sleep 10
    git fetch -q origin main || continue
    now=$(git show "origin/main:$PROBE" 2>/dev/null | jq -r .last_success)
    if [ -n "$now" ] && [ "$now" \> "$before" ]; then
      echo "VERIFIED the scholarships stamp moved: $before -> $now"
      exit 0
    fi
  done
  echo "PENDING the scholarships stamp has not moved yet (before $before)"
  exit 1
fi

exec 9>"${TMPDIR:-/tmp}/nursegulf-floor.lock"
if ! flock -w 900 9; then
  echo "FAIL another floor held the tree lock for 900s; not starting"
  exit 1
fi

git fetch -q origin main || { echo "FAIL fetch origin main"; exit 1; }
stamp_last=$(git show "origin/main:$PROBE" 2>/dev/null | jq -r .last_success)
last_epoch=$(printf '%s' "$stamp_last" | jq -Rr 'fromdate' 2>/dev/null)
[ -n "$last_epoch" ] || last_epoch=$(date -u -d "$stamp_last" +%s 2>/dev/null)
if [ -z "$last_epoch" ]; then
  # A stamp that cannot be read is not a stamp that is fresh. The gate reports MISSING for this, so the
  # floor starts the sweep - once per BLIND_MIN, on the same marker the unreadable-API path uses.
  echo "FAIL cannot read last_success from origin/main:$PROBE"
  last=""
  age_min=999999
else
  last=$stamp_last
  age_min=$(( ( $(date -u +%s) - last_epoch ) / 60 ))
fi

auth_hdr=()
[ -n "${GITHUB_TOKEN:-}" ] && auth_hdr=(-H "Authorization: Bearer $GITHUB_TOKEN")
runs=$(curl -sS --max-time 20 ${auth_hdr[@]+"${auth_hdr[@]}"} "$API/actions/workflows/$WORKFLOW/runs?per_page=50" 2>/dev/null)
has_runs=$(printf '%s' "$runs" | jq -r 'if (.workflow_runs|type)=="array" then "yes" else "no" end' 2>/dev/null)
inflight=unreadable
attempts=0
prev_created=""; prev_conclusion=""; prev_id=""; prev_url=""; prev_status=""; prev_age=0
if [ "$has_runs" = "yes" ]; then
  inflight=$(printf '%s' "$runs" | jq -r '[.workflow_runs[] | select(.status != "completed")] | length')
  attempt_line=$(printf '%s' "$runs" | jq -r --arg last "${last:-}" '
    [ .workflow_runs[] | select(.created_at > $last) ] | sort_by(.created_at) | reverse
    | [ length, (.[0].created_at // ""), (.[0].conclusion // ""), (.[0].id // ""),
        (.[0].html_url // ""), (.[0].status // "") ] | map(tostring) | join("|")' 2>/dev/null)
  IFS='|' read -r attempts prev_created prev_conclusion prev_id prev_url prev_status <<<"$attempt_line"
  [ -n "$attempts" ] || attempts=0
  if [ -n "$prev_created" ]; then
    prev_epoch=$(printf '%s' "$prev_created" | jq -Rr 'fromdate' 2>/dev/null)
    [ -n "$prev_epoch" ] || prev_epoch=$(date -u -d "$prev_created" +%s 2>/dev/null)
    if [ -n "$prev_epoch" ]; then prev_age=$(( ( $(date -u +%s) - prev_epoch ) / 60 )); fi
  fi
fi

blind_dispatch_allowed() {
  [ -f "$BLIND_MARKER" ] || return 0
  at=$(jq -r '.at // 0' "$BLIND_MARKER" 2>/dev/null)
  [ -n "$at" ] || return 0
  b_epoch=$(date -u -d "$at" +%s 2>/dev/null) || return 0
  [ -z "$b_epoch" ] && return 0
  b_age=$(( ( $(date -u +%s) - b_epoch ) / 60 ))
  if [ "$b_age" -lt "$BLIND_MIN" ]; then
    echo "blind dispatch withheld: the last one was ${b_age}m ago, inside the ${BLIND_MIN}m window" >&2
    return 1
  fi
  return 0
}

dispatch=false
blind=false
probe_note=""
if [ "$inflight" = "unreadable" ]; then
  if [ "$age_min" -gt "$WINDOW_MIN" ] && blind_dispatch_allowed; then
    decision=stale-blind
    dispatch=true
    blind=true
    probe_note="api unreadable; the feed is ${age_min}m old, past the ${WINDOW_MIN}m window, so this floor dispatched without confirming no run was in flight"
  else
    decision=probe-unreadable
    if [ "$age_min" -gt "$WINDOW_MIN" ]; then
      probe_note="probe unreadable: the feed is ${age_min}m old and a blind dispatch inside the last ${BLIND_MIN}m was withheld - this floor could not see the run list, so it did not dispatch"
    else
      probe_note="probe unreadable: the feed is ${age_min}m old, inside the ${WINDOW_MIN}m window, but the run list could not be read - nothing was dispatched"
    fi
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
  probe_note="a run was started ${prev_age}m ago (${prev_id}) and the feed has not moved yet; the next dispatch waits until ${RETRY_MIN}m have passed"
fi

# A SECOND READ BEFORE IT ACTS, the same rule the other floors follow: ask the same question twice and
# dispatch only when the answers agree. Any run created inside RECENT_MIN counts as already on its way.
if [ "$dispatch" = "true" ] && [ "$blind" != "true" ] && [ "$DRY_RUN" != "1" ]; then
  runs2=$(curl -sS --max-time 20 ${auth_hdr[@]+"${auth_hdr[@]}"} "$API/actions/workflows/$WORKFLOW/runs?per_page=50" 2>/dev/null)
  has2=$(printf '%s' "$runs2" | jq -r 'if (.workflow_runs|type)=="array" then "yes" else "no" end' 2>/dev/null)
  if [ "$has2" != "yes" ]; then
    decision=recheck-unreadable
    dispatch=false
    probe_note="held: the first read said nothing was in flight and the confirming read could not be made, so nothing was dispatched"
  else
    recent=$(printf '%s' "$runs2" | jq -r --argjson win "$RECENT_MIN" --arg now "$(date -u +%Y-%m-%dT%H:%M:%SZ)" '
      [ .workflow_runs[] | select((.created_at // "") != "") | select((($now|fromdate) - (.created_at|fromdate)) / 60 < $win) ] | length' 2>/dev/null)
    ids1=$(printf '%s' "$runs"  | jq -r '[.workflow_runs[].id] | sort | join(",")' 2>/dev/null)
    ids2=$(printf '%s' "$runs2" | jq -r '[.workflow_runs[].id] | sort | join(",")' 2>/dev/null)
    if [ "${recent:-0}" -gt 0 ]; then
      decision=in-flight
      dispatch=false
      probe_note="held: the confirming read shows a run created inside the last ${RECENT_MIN}m, so a refresh is already on its way"
    elif [ "$ids1" != "$ids2" ]; then
      decision=probe-disagreed
      dispatch=false
      probe_note="probe disagreed with itself, held: the two reads of the run list do not name the same runs"
    fi
  fi
fi

echo "last_success: ${last:-unreadable}"
echo "age_minutes: $age_min (window $WINDOW_MIN)"
echo "runs_in_flight: $inflight"
echo "attempts_since_success: $attempts"
[ -n "$prev_id" ] && echo "last_attempt: $prev_id $prev_created status=$prev_status conclusion=$prev_conclusion (${prev_age}m old)"
echo "decision: $decision"
# WHAT THIS RUN IS ABOUT TO DO, BEFORE IT DOES IT (23 December 2026). The line above says what the
# floor concluded; it does not say whether this run will act on it, so a reader who greps for
# "decision" cannot tell a read from a dispatch - which is how this floor came to dispatch twice in
# one minute on 23 December, on a second run made only to read the first one's output. The intent is
# printed here, before any side effect, and DRY_RUN=1 decides without starting anything.
if [ "${dispatch:-false}" = "true" ]; then
  if [ "${DRY_RUN:-0}" = "1" ]; then
    echo "would act: this run would start feeds-refresh.yml - DRY_RUN=1, so nothing was started"
  else
    echo "acting: this run will start feeds-refresh.yml - DRY_RUN=1 decides without starting anything"
  fi
fi
[ -n "$probe_note" ] && echo "note: $probe_note"

# An in-flight hold is not a settled decision, so it is not stamped on main; it goes to the step summary
# where a person reading the run can see it without a commit that could reject a collector's push.
if [ "$decision" = "in-flight" ] && [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  printf -- '- %s: %s\n' "$(basename "$0")" "${probe_note:-a run is in flight}" >> "$GITHUB_STEP_SUMMARY"
fi

if [ "$decision" = "in-flight" ]; then
  echo "main left alone: $decision is a state where the sweep may be running, so no stamp is committed"
  exit 0
fi

# ---- IS A SWEEP ALREADY ON ITS WAY? -------------------------------------------------------------
# The Actions run list lagged a real run by 36s on 23 December: a second evaluation at 09:00:32Z still
# saw the run created at 08:59:56Z as absent, decided stale, and dispatched again. The floor knows
# better than the run list, because it pushes the trigger file itself: a trigger pushed inside this
# window is in flight by definition. This sits after every writer of `decision` and immediately before
# the act gate, so nothing below can overwrite it.
TRIG_MIN=${TRIG_MIN:-20}
if [ "$dispatch" = "true" ] && [ "${blind:-false}" != "true" ]; then
  if trig_ct=$(git -C "$REPO" log -1 --format=%ct -- feeds-refresh.trigger 2>/dev/null) && [ -n "$trig_ct" ]; then
    trig_age=$(( ( $(date -u +%s) - trig_ct ) / 60 ))
    if [ "$trig_age" -lt "$TRIG_MIN" ]; then
      decision=trigger-in-flight
      dispatch=false
      echo "note the trigger file feeds-refresh.trigger was pushed ${trig_age}m ago, inside the ${TRIG_MIN}m window, so a sweep is already on its way - held on the record rather than the run list"
    fi
  else
    decision=trigger-unreadable
    dispatch=false
    echo "note the push time of feeds-refresh.trigger could not be read in $REPO, so this run will not act on a guess"
  fi
fi
# ---- ACTS ----------------------------------------------------------------------------------------
started_by=none
if [ "$dispatch" = true ]; then
  line="dispatched $(date -Iseconds) by scholarships floor, last successful refresh ${last:-unreadable}, ${age_min}m old"
  if [ "$blind" = "true" ]; then
    line="BLIND dispatch $(date -Iseconds) by scholarships floor: the API was unreadable; last successful refresh ${last:-unreadable}, ${age_min}m old, past the ${WINDOW_MIN}m window"
  fi
  if [ "$DRY_RUN" = "1" ]; then
    echo "DRY_RUN: would write $TRIGGER: $line"
    echo "DRY_RUN: would start $WORKFLOW by workflow_dispatch (or the trigger push when there is no token)"
  else
    cat > "$TRIGGER" <<EOF
# Dispatch signal for feeds-refresh.yml. Nothing reads it; the workflow watches this path.
$line
EOF
    git add "$TRIGGER"
    if start_workflow "$WORKFLOW"; then
      started_by=workflow_dispatch
      echo "started: $WORKFLOW by workflow_dispatch - the trigger push cannot start it from CI"
    else
      rc=$?
      if [ "$rc" = "2" ]; then
        started_by=push
        echo "started: $WORKFLOW by the trigger push (no token in this shell)"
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
 "job": "scholarships-floor",
 "phase": "decided",
 "checked_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
 "last_success": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
 "decision": "$decision",
 "probe_note": "${probe_note:-}",
 "blind": ${blind},
 "age_minutes": $age_min,
 "window_minutes": $WINDOW_MIN,
 "retry_minutes": $RETRY_MIN,
 "basis": "state/liveness/feeds-refresh.refresh-scholarships.json last_success (the field the feed's LATE bound is stated in)",
 "feed_last_success": "${last:-}",
 "feed_stale_after_minutes": 720,
 "runs_in_flight": "$inflight",
 "attempts_since_success": ${attempts:-0},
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
if ! git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "scholarships: the floor says $decision (last refresh ${last:-unreadable}, ${age_min}m old)"; then
  echo "note: nothing to commit, the floor's own stamp is unchanged"
fi
push_main || { echo "FAIL push"; exit 1; }
echo "stamped: $decision"
exit 0
