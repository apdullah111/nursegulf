#!/bin/bash
# The liveness floor: a push to liveness.trigger when the daily check's own stamp has gone stale, so
# the one job that watches every other job does not depend on a cron that has been arriving late.
#
# Modelled on scripts/dispatch-documents-floor.sh and scripts/dispatch-forms-floor.sh, and it is the
# third floor for a reason the first two made unavoidable.
#
# WHY IT EXISTS. On 21 December 2026 the liveness gate was red on every cycle: the liveness-check stamp
# was 1,513.9 minutes old against a 1,500-minute bound, while the workflow was active, its cron was
# 40 6 * * *, and GitHub was firing it six to eleven hours after the cron minute - and on one day not
# at all. So the messenger was late, not dead, and the gate had one word for both. The checker now says
# which (SCHEDULER LATE / STOPPED / NOT STAMPING / RUNNING LATE), but a checker that is only woken by a
# best-effort cron can still be late by half a day. This floor gives it the path the other three sweeps
# already have: a push to a trigger file, made by the deploy lane, which starts the workflow every time
# it is made. The cron stays in liveness.yml as the backstop for the day the lane is not running.
#
# THE TWO PIECES DO DIFFERENT JOBS, AND MUST NOT EACH CLAIM THE OTHER'S. This floor answers one question
# - has the check stamped inside its window, and if not, start it. It does not judge whether any other
# job is healthy; that is the checker's verdict, and the checker is the only thing that reads the whole
# registry. A floor that also rendered verdicts would be a second opinion on the same fact, and two
# opinions is how a record starts disagreeing with itself.
#
# WHAT IT MEASURES. state/liveness/liveness-check.json last_success - the field the gate itself is
# defined against, written by scripts/liveness_stamp.py after the checker has read every stamp. Not the
# run's created_at and not written_at: a run that started and crashed must not look like a success, and
# the field the bound is stated in is the field the bound is measured in. (The documents floor learned
# this the hard way on 18 December, one field away from its property.)
#
# THE WINDOW IS 120 MINUTES (main, 1 January 2027). It was 1200, and that was the wrong number for what
# this check is for: twenty hours of silence from the one job that watches every other stamp is a daily
# check wearing a shorter name, so a site that went down inside that window would have been noticed last
# by the thing that exists to notice. Two hours is the cadence, and state/liveness/registry.json now
# bounds the check at 180 minutes, so a miss is named inside three hours and a healthy check leaves its
# stamp about an hour inside that bound. What the change costs: the check now runs about twelve times a
# day instead of once. It is read-only, reads the stamps and one run list, writes nothing but its own
# stamp, and its job timeout is five minutes, so the cost is runs and a stamp commit each, not a build.
# The cron at 40 6 * * * stays as the backstop for the day this lane is not running.
#
# Why it reads the API before it pushes: a run that started minutes ago has not stamped yet, so a blind
# push would start a second check on top of it. It no-ops while any liveness.yml run is queued or in
# progress, and no-ops while the stamp is inside the window.
#
# What it commits: state/liveness/liveness-floor.json on every settled decision, so a floor finding no
# work is separable from a floor that never ran. It does not commit on in-flight, and it skips the
# commit when the previous stamp is under an hour old with an unchanged decision.
#
# THE STAMP IS A SAMPLE. THE RUN LIST IS THE RECORD. The same caveat the documents floor carries, for
# the same reason: a check can be started by floors.yml holding GITHUB_TOKEN, by this lane's wake, by a
# hand push, or by the cron, and only the provider's run list sees all four. When the stamp and the run
# list disagree about whether anything was tried, the run list is the record.
#
# Modes:
#   check                       decide, stamp, and push the trigger only when stale and nothing is in
#                               flight. Prints the last_success it saw, for verify.
#   verify <last_success> [s]   poll for liveness-check.json last_success to move past that value.
#
# Test the decision without touching main:
#   DRY_RUN=1 REPO=/path/to/clone sh scripts/dispatch-liveness-floor.sh check
set -uo pipefail
REPO=${REPO:-/downloads/ng-final}
REMOTE=${REMOTE:-git@github.com:apdullah111/nursegulf.git}
API=${API:-https://api.github.com/repos/apdullah111/nursegulf}
WORKFLOW=${WORKFLOW:-liveness.yml}

# The same dispatch helper, and the same reason: GitHub does not start a workflow run from an event
# created by GITHUB_TOKEN, so inside floors.yml the trigger push is only the record of the decision and
# workflow_dispatch is what actually starts the run. No token means a hand run, where the push is the
# dispatch.
start_workflow() {
  [ -n "${GITHUB_TOKEN:-}" ] || return 2
  code=$(curl -sS -o /tmp/liveness-floor-dispatch.json -w '%{http_code}' --max-time 20 \
    -X POST \
    -H "Authorization: Bearer $GITHUB_TOKEN" \
    -H 'Accept: application/vnd.github+json' \
    "$API/actions/workflows/$1/dispatches" \
    -d '{"ref":"main"}' 2>/dev/null)
  case "$code" in
    204) return 0 ;;
    *) echo "dispatch of $1 failed: HTTP ${code:-none} $(head -c 300 /tmp/liveness-floor-dispatch.json 2>/dev/null)"; return 1 ;;
  esac
}
#
# THE RULE FOR ANY WINDOW IN THIS FILE (learned 1 January 2027, when this one was wrong twice in an hour).
# A bound must exceed the threshold it is measured against, plus the granularity of whatever triggers the
# decision, plus the time the job itself takes, plus real slack. This floor only decides at its own wake
# times, so a 120-minute threshold with a 30-minute wake is a 120-to-150-minute cadence and not a 120 one:
# the first bound of 180 left 29 minutes of margin and was moved to 210. A bound set to the nominal
# interval describes an intention rather than the system, and it will sit on the edge every time.
WINDOW_MIN=${WINDOW_MIN:-120}
RETRY_MIN=${RETRY_MIN:-30}
BLIND_MIN=${BLIND_MIN:-60}
BLIND_MARKER=${BLIND_MARKER:-/tmp/nursegulf-liveness-floor-blind.json}
DRY_RUN=${DRY_RUN:-0}
PROBE=state/liveness/liveness-check.json
STAMP=state/liveness/liveness-floor.json
TRIGGER=liveness.trigger
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=no"
cd "$REPO" || { echo "FAIL no repo at $REPO"; exit 1; }

# Three floors share this checkout and all commit state under state/liveness/. A tree left mid-rebase
# by one makes every dispatch in the repository refuse, so clear it here before this run starts.
if [ -d .git/rebase-merge ] || [ -d .git/rebase-apply ]; then
  echo "note a rebase was left in progress by an earlier run; aborting it before this one starts"
  git rebase --abort 2>/dev/null || true
fi
# Start on main, not on whatever the checkout holds: this run commits state the collectors also write.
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
# Run the body main says. A shell reads a script as it goes, so a run that resets this tree mid-script
# keeps executing the copy it had already loaded - the first run after any change would run the OLD body
# while the record said the new one was running. Read it out of origin/main, after the fetch above, and
# exec it. The guard stops a loop; a body that cannot be read falls through with a line saying so.
if [ -z "${NURSEGULF_FLOOR_BODY:-}" ]; then
  _body=$(git show "origin/main:scripts/dispatch-liveness-floor.sh" 2>/dev/null)
  if [ -n "$_body" ]; then
    _btmp="${TMPDIR:-/tmp}/nursegulf-floor-body-liveness.sh"
    printf '%s\n' "$_body" > "$_btmp" || _btmp=""
    if [ -n "$_btmp" ]; then
      NURSEGULF_FLOOR_BODY="origin/main:scripts/dispatch-liveness-floor.sh" exec bash "$_btmp" "$@"
    fi
  fi
  echo "note origin/main:scripts/dispatch-liveness-floor.sh could not be read here, so this run uses the copy on disk"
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
      echo "VERIFIED the liveness stamp moved: $before -> $now"
      exit 0
    fi
  done
  echo "PENDING the liveness stamp has not moved yet (before $before)"
  exit 1
fi

# One lock for every floor in this checkout: they share the branch, and a tree mid-rebase makes every
# other dispatch in the repository refuse. The stamps are read across floors on purpose, so the answer
# is mutual exclusion rather than separate paths.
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
  # A stamp that cannot be read is not a stamp that is fresh. The gate itself reports MISSING for this,
  # so the floor starts the check - once per BLIND_MIN, on the same marker the unreadable-API path uses.
  echo "FAIL cannot read last_success from origin/main:$PROBE"
  stamp_last=""
  age_min=999999
else
  last=$stamp_last
  age_min=$(( ( $(date -u +%s) - last_epoch ) / 60 ))
fi

auth_hdr=()
[ -n "${GITHUB_TOKEN:-}" ] && auth_hdr=(-H "Authorization: Bearer $GITHUB_TOKEN")
# A READ THAT CAN BE REPEATED, for the same reason the collector floors gained one on 21 December:
# a probe that lags is a dispatch on a copy of the truth that has already moved. RUNS_JSON may hold one
# response or a list of them, consumed in order, so the lagging case is tested rather than assumed.
read_runs() {
  if [ -n "${RUNS_JSON:-}" ]; then
    # One object, or a list of responses consumed in order. A one-element list is the first response,
    # not a malformed fixture: the "a run is in flight" case is exactly one response.
    jq -c --argjson i "$1" 'if type=="array" then (if length == 1 then .[0] else .[$i-1] end) else . end' "$RUNS_JSON" 2>/dev/null
    return
  fi
  curl -sS --max-time 20 ${auth_hdr[@]+"${auth_hdr[@]}"} "$API/actions/workflows/$WORKFLOW/runs?per_page=50" 2>/dev/null
}
runs=$(read_runs 1)
has_runs=$(printf '%s' "$runs" | jq -r 'if (.workflow_runs|type)=="array" then "yes" else "no" end' 2>/dev/null)
inflight=unreadable
attempts=0
prev_created=""; prev_conclusion=""; prev_id=""; prev_url=""; prev_status=""; prev_age=0
if [ "$has_runs" = "yes" ]; then
  inflight=$(printf '%s' "$runs" | jq -r '[.workflow_runs[] | select(.status != "completed")] | length')
  # An attempt is a run CREATED after the last success: the run that produced it was created before it,
  # so the comparison is strict and that run is not counted as an attempt on itself.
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
  # The record decides; the API only advises. A duplicate check is cheap and idempotent; a messenger
  # that has not run for a day is a silent failure. Bounded to one blind dispatch per BLIND_MIN.
  if [ "$age_min" -gt "$WINDOW_MIN" ] && blind_dispatch_allowed; then
    decision=stale-blind
    dispatch=true
    blind=true
    api_note="api unreadable; overdue by $(( age_min - WINDOW_MIN ))m, dispatched without confirming no run was in flight"
    blind_reason="$api_note"
  else
    # A BLIND RUN MUST NOT LOOK LIKE A DECIDED ONE, main's ruling 21 December 2026: an unreadable API used
    # to decide inside-cadence or stale-unattempted, the same words this floor uses when it HAS read the
    # run list and made a judgement - so from outside, a floor that could not see was indistinguishable
    # from one that looked and found nothing to do. It names itself now, and says which case it was.
    # THE DECISION NAMES ITS SOURCE (main, 1 January 2027). When the run list cannot be read the
    # record still decides: the stamp in this tree says whether the job is inside its window, and
    # that answer needs no token. The word says which source it came from, so a reader can tell a
    # stamp decision from an API one - the same reason the blind dispatch has its own word.
    decision=inside-cadence-from-stamp
    if [ "$age_min" -gt "$WINDOW_MIN" ]; then
      api_note="probe unreadable: overdue by $(( age_min - WINDOW_MIN ))m, and a blind dispatch inside the last ${BLIND_MIN}m was withheld - this floor could not see the run list, so it did not dispatch"
    else
      api_note="probe unreadable: the record is ${age_min}m old, inside the ${WINDOW_MIN}m window, but the run list could not be read - nothing was dispatched"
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
# The same rule the two collector floors follow since 21 December 2026: ask the same question twice and
# dispatch only when the answers agree, count any run created inside RECENT_MIN minutes as in flight,
# and write a disagreement into the stamp in its own words rather than absorbing it.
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
      probe_note="held: the confirming read shows a run created inside the last ${RECENT_MIN}m, so a check is already on its way"
    elif [ "$ids1" != "$ids2" ]; then
      decision=probe-disagreed
      dispatch=false
      probe_note="probe disagreed with itself, held: the two reads of the run list do not name the same runs, so this floor did not dispatch"
    fi
  fi
fi

echo "last_success: ${last:-unreadable}"
echo "age_minutes: $age_min (window $WINDOW_MIN)"
echo "runs_in_flight: $inflight"
echo "attempts_since_success: $attempts"
[ -n "$prev_id" ] && echo "last_attempt: $prev_id $prev_created status=$prev_status conclusion=$prev_conclusion (${prev_age}m old)"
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

# The floor's own record, stamped before it acts, and only when it is going to act: an idle run that
# dies has nothing to explain, and the settled stamp below already gives hourly liveness. last_success
# is null on purpose - a run that started and never settled must read as MISSING, not as a fresh
# success. The check's own value moves to check_last_success so the two are never confused.
if [ "$decision" != "in-flight" ] && [ "$dispatch" = "true" ]; then
  started_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  eval_json=$(cat <<EOF
{
 "job": "liveness-floor",
 "phase": "evaluating",
 "started_at": "$started_at",
 "checked_at": "$started_at",
 "decision": "$decision",
 "probe_note": "${probe_note:-}",
 "age_minutes": $age_min,
 "window_minutes": $WINDOW_MIN,
 "last_success": null,
 "check_last_success": "${last:-}"
}
EOF
)
  if [ "$DRY_RUN" = "1" ]; then
    echo "DRY_RUN: would write and push $STAMP with phase evaluating before it acts"
    printf '%s\n' "$eval_json"
  else
    printf '%s\n' "$eval_json" > "$STAMP"
    git add "$STAMP"
    git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "liveness-floor: the floor is evaluating ($decision)" || true
    if push_main; then
      echo "recorded: $STAMP phase evaluating, before acting"
    else
      echo "warn the evaluating record did not land; the decision below still stands and its own stamp carries the record"
    fi
  fi
fi

if [ "$decision" = "in-flight" ]; then
  echo "main left alone: $decision is a state where the check may be running, so no stamp is committed"
  exit 0
fi

prev=$(git show "origin/main:$STAMP" 2>/dev/null)
prev_decision=$(printf '%s' "$prev" | jq -r '.decision // ""' 2>/dev/null)
prev_checked=$(printf '%s' "$prev" | jq -r '.checked_at // ""' 2>/dev/null)
prev_phase=$(printf '%s' "$prev" | jq -r '.phase // ""' 2>/dev/null)
prev_epoch=$(printf '%s' "$prev_checked" | jq -Rr 'fromdate? // empty' 2>/dev/null)
if [ -n "$prev_epoch" ]; then
  stamp_age=$(( ( $(date -u +%s) - prev_epoch ) / 60 ))
  # An unsettled record is always settled by the next run: phase evaluating with last_success null must
  # not sit for an hour because the decision has not changed.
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
# ---- A MESSENGER THAT KEEPS DYING IN THE SAME STEP IS NOT DISPATCHED INTO AGAIN -----------------
# 28 December 2026. The 10:17Z run passed its check - rc 0, no job had crossed - and failed its stamp
# step. last_success never moved, so twenty minutes later this floor read stale and fired again, and
# would have gone on firing every thirty minutes into a step that could not succeed. That is a loop
# that keeps itself alive, so the floor now looks at the last three completed runs of the workflow it
# is about to start: three failures at the SAME step is a broken messenger rather than a stale check,
# and dispatching into it again only produces another red run and another unchanged stamp.
# WHAT IT CANNOT DO: stop the check being run. A person pushing liveness.trigger still starts it, the
# workflow's own cron still starts it, and LIVENESS_FLOOR_FORCE=1 makes this floor dispatch anyway.
# The hold is printed with the step name and the run ids, so the next person knows what to fix.
_failed_step_of_run() {
  curl -sS --max-time 20 ${auth_hdr[@]+"${auth_hdr[@]}"} "$API/actions/runs/$1/jobs" 2>/dev/null \
    | jq -r '[.jobs[].steps[]? | select(.conclusion=="failure") | .name][0] // ""' 2>/dev/null
}
messenger_broken() {
  [ "${LIVENESS_FLOOR_FORCE:-0}" = "1" ] && return 1
  local steps=${LIVENESS_FLOOR_FAILED_STEPS:-} runs ids id first other
  local -a list=()
  if [ -z "$steps" ]; then
    runs=$(curl -sS --max-time 20 ${auth_hdr[@]+"${auth_hdr[@]}"} "$API/actions/workflows/$WORKFLOW/runs?per_page=6&status=completed" 2>/dev/null) || return 1
    [ -n "$runs" ] || return 1
    ids=$(printf '%s' "$runs" | jq -r '.workflow_runs[:3][] | select(.conclusion=="failure") | .id' 2>/dev/null)
    [ "$(printf '%s\n' "$ids" | grep -c .)" -eq 3 ] || return 1
    for id in $ids; do list+=("$(_failed_step_of_run "$id")"); done
  else
    IFS='|' read -r -a list <<< "$steps"
  fi
  [ "${#list[@]}" -eq 3 ] || return 1
  first=${list[0]}
  [ -n "$first" ] || return 1
  for other in "${list[@]}"; do
    [ "$other" = "$first" ] || return 1
  done
  MESSENGER_STEP=$first
  MESSENGER_RUNS=${ids:-$steps}
  return 0
}

if [ "$dispatch" = "true" ] && [ "${blind:-false}" != "true" ] && messenger_broken; then
  decision=messenger-broken
  dispatch=false
  echo "note the last three completed runs of $WORKFLOW all failed at the step \"$MESSENGER_STEP\" ($(printf '%s' "$MESSENGER_RUNS" | tr '\n' ' ')), so this floor is not dispatching into it again - the check itself is not stale, the thing that records it is broken. Fix the step, or set LIVENESS_FLOOR_FORCE=1 to dispatch anyway, or push $TRIGGER by hand."
fi

if [ "$dispatch" = "true" ] && [ "${blind:-false}" != "true" ]; then
  if trig_ct=$(git -C "$REPO" log -1 --format=%ct -- liveness.trigger 2>/dev/null) && [ -n "$trig_ct" ]; then
    trig_age=$(( ( $(date -u +%s) - trig_ct ) / 60 ))
    if [ "$trig_age" -lt "$TRIG_MIN" ]; then
      decision=trigger-in-flight
      dispatch=false
      echo "note the trigger file liveness.trigger was pushed ${trig_age}m ago, inside the ${TRIG_MIN}m window, so a sweep is already on its way - held on the record rather than the run list"
    fi
  else
    decision=trigger-unreadable
    dispatch=false
    echo "note the push time of liveness.trigger could not be read in $REPO, so this run will not act on a guess"
  fi
fi
# THE VERDICT IS PRINTED LAST, AFTER EVERY BLOCK THAT CAN CHANGE IT (28 December 2026). These two lines
# used to sit above the in-flight and messenger guards, so a run that held said "decision:
# stale-unattempted" and "would act" and then explained underneath why it did neither. A reader under
# pressure takes the first line they see; a verdict that contradicts the note below it is the same
# defect as a table that disagrees with its own total. So the decision and the intent are printed here,
# immediately before the only block that acts, and nothing below can revise them.
echo "decision: $decision"
# WHAT THIS RUN IS ABOUT TO DO, BEFORE IT DOES IT (23 December 2026). The line above says what the
# floor concluded; it does not say whether this run will act on it, so a reader who greps for
# "decision" cannot tell a read from a dispatch - which is how this floor came to dispatch twice in
# one minute on 23 December, on a second run made only to read the first one's output. The intent is
# printed here, before any side effect, and DRY_RUN=1 decides without starting anything.
if [ "${dispatch:-false}" = "true" ]; then
  if [ "${DRY_RUN:-0}" = "1" ]; then
    echo "would act: this run would start liveness.yml - DRY_RUN=1, so nothing was started"
  else
    echo "acting: this run will start liveness.yml - DRY_RUN=1 decides without starting anything"
  fi
else
  echo "not acting: $decision - nothing is dispatched and $TRIGGER is left as it is"
fi
# ---- ACTS ----------------------------------------------------------------------------------------
started_by=none
if [ "$dispatch" = true ]; then
  line="dispatched $(date -Iseconds) by liveness floor, last successful check ${last:-unreadable}, ${age_min}m old"
  if [ "$blind" = "true" ]; then
    line="BLIND dispatch $(date -Iseconds) by liveness floor: the API was unreadable, so this floor did not know whether a check was already in flight; last successful check ${last:-unreadable}, ${age_min}m old, past the ${WINDOW_MIN}m window plus ${BLIND_MIN}m"
    blind_reason="api unreadable; age ${age_min}m past window ${WINDOW_MIN}m, dispatched without confirming no run was in flight"
  fi
  if [ "$DRY_RUN" = "1" ]; then
    echo "DRY_RUN: would write $TRIGGER: $line"
    if [ -n "${GITHUB_TOKEN:-}" ]; then
      echo "DRY_RUN: would start $WORKFLOW by workflow_dispatch"
    else
      echo "DRY_RUN: would start $WORKFLOW by the trigger push (no token in this shell)"
    fi
  else
    cat > "$TRIGGER" <<EOF
# Dispatch signal for liveness.yml. The workflow reads none of it and only watches this path.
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
        echo "FAIL the check was not started: the push cannot start it from CI and the dispatch call failed"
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
 "job": "liveness-floor",
 "phase": "decided",
 "checked_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
 "last_success": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
 "decision": "$decision",
 "probe_note": "${probe_note:-}",
 "blind": ${blind:-false},
 "blind_reason": "${blind_reason:-}",
 "age_minutes": $age_min,
 "window_minutes": $WINDOW_MIN,
 "retry_minutes": $RETRY_MIN,
 "basis": "state/liveness/liveness-check.json last_success (the field the gate's bound is stated in)",
 "check_last_success": "${last:-}",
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
if ! git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "liveness: the floor says $decision (last successful check ${last:-unreadable}, ${age_min}m old)"; then
  echo "note: nothing to commit, the floor's own stamp is unchanged"
fi
push_main || { echo "FAIL push"; exit 1; }
echo "stamped: $decision"
exit 0
