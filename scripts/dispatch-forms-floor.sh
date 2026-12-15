#!/bin/bash
# The forms floor: a push to forms-recheck.trigger when the five-hourly sweep has gone stale, so the
# collector runs on the one path that has ever worked.
#
# Why a push and not a cron: on 14 December every scheduled workflow in this repo stopped at 09:04Z
# and stayed stopped for ten hours, and when the cron was restored at 1f557fd the very next slot,
# 20:23Z, produced no run at all. Every forms sweep that did run that day ran because
# forms-recheck.trigger was pushed. A push starts the workflow every time it is made.
#
# Why it reads the API before it pushes. The liveness stamp is committed at the END of a successful
# run, so a collector that started three minutes ago still shows a stale file and a floor guarding on
# that file alone would dispatch straight into a live run. And forms-recheck.yml sets
# concurrency: forms-recheck with cancel-in-progress: false, which QUEUES a second run rather than
# dropping it, so a blind push costs a second full sweep and a second commit. The floor therefore
# no-ops while any run is queued or in progress, and no-ops while the last success is inside the
# window.
#
# If the API cannot be read it does not dispatch. A duplicate sweep is a write on main; a missed sweep
# is the state the page now reports honestly, naming the last completed check.
#
# What it commits, and what it refuses to. Every evaluation that reaches a settled decision writes
# state/liveness/forms-floor.json, because a floor that has been finding no work has to be separable
# from a floor that never ran. It does NOT commit on in-flight or api-unreadable: both are states
# where a collector may be running or about to, and a stamp commit landing in the middle of one can
# make the collector's own push be rejected. It also skips the commit when the previous stamp is
# under an hour old and the decision is unchanged, so an idle floor leaves an hourly checked_at
# rather than turning main into a metronome. A stale decision always commits, because it dispatches.
#
# Why it lives here and not in a scheduler of its own: it is run from a task agent's wake, the same
# way scripts/dispatch-feeds-floor.sh is. That is a dependency on an agent being alive, written down
# here rather than discovered later. The durable version is a Cloudflare Worker on a cron trigger
# calling the dispatch endpoint with a token scoped to actions:write; it is not built because the
# token is the user's to create.
#
# Modes, because one shell call cannot wait for a sweep:
#   check                       decide, stamp, and push the trigger only when it is stale and nothing
#                               is in flight. Prints the last_success it saw, for verify.
#   verify <last_success> [s]   poll for the liveness stamp to move past that value.
#
# WINDOW_MIN is 360: the 300-minute cadence plus the same one hour of slack the page uses, so the
# floor and the page agree on what "kept" means.
#
# Test the decision without touching main:
#   DRY_RUN=1 REPO=/path/to/clone sh scripts/dispatch-forms-floor.sh check
set -uo pipefail
REPO=${REPO:-/downloads/ng-final}
REMOTE=${REMOTE:-git@github.com:apdullah111/nursegulf.git}
API=${API:-https://api.github.com/repos/apdullah111/nursegulf}

# How the sweep is started, and why the push alone was not enough.
# The trigger push below is a dispatch when a human or a deploy key makes it - that is the one path
# that has ever started forms-recheck.yml. It is not a dispatch when CI makes it: GitHub does not start a workflow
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
WINDOW_MIN=${WINDOW_MIN:-360}
DRY_RUN=${DRY_RUN:-0}
LIVE=state/liveness/forms-recheck.recheck.json
STAMP=state/liveness/forms-floor.json
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=no"
cd "$REPO" || { echo "FAIL no repo at $REPO"; exit 1; }
MODE=${1:-check}

push_main() {
  for attempt in 1 2 3; do
    if git push -q "$REMOTE" HEAD:main; then return 0; fi
    echo "push rejected (attempt $attempt), rebasing on main"
    git fetch -q origin main && git rebase -q origin/main || return 1
  done
  return 1
}

if [ "$MODE" = "verify" ]; then
  before=${2:?verify needs the last_success value check printed}
  budget=${3:-100}
  for i in $(seq 1 $((budget / 10))); do
    sleep 10
    git fetch -q origin main || continue
    now=$(git show "origin/main:$LIVE" 2>/dev/null | jq -r .last_success)
    if [ -n "$now" ] && [ "$now" \> "$before" ]; then
      echo "VERIFIED the forms liveness stamp moved: $before -> $now"
      exit 0
    fi
  done
  echo "PENDING no forms liveness stamp moved yet (before $before)"
  exit 1
fi

git fetch -q origin main || { echo "FAIL fetch origin main"; exit 1; }
last=$(git show "origin/main:$LIVE" 2>/dev/null | jq -r .last_success)
if [ -z "$last" ] || [ "$last" = "null" ]; then
  echo "FAIL cannot read last_success from origin/main:$LIVE"
  exit 1
fi
last_epoch=$(printf '%s' "$last" | jq -Rr 'fromdate' 2>/dev/null)
[ -n "$last_epoch" ] || last_epoch=$(date -u -d "$last" +%s 2>/dev/null)
if [ -z "$last_epoch" ]; then
  echo "FAIL cannot parse last_success $last"
  exit 1
fi
age_min=$(( ( $(date -u +%s) - last_epoch ) / 60 ))

auth_hdr=()
[ -n "${GITHUB_TOKEN:-}" ] && auth_hdr=(-H "Authorization: Bearer $GITHUB_TOKEN")
runs=$(curl -sS --max-time 20 ${auth_hdr[@]+"${auth_hdr[@]}"} "$API/actions/workflows/forms-recheck.yml/runs?per_page=5" 2>/dev/null)
has_runs=$(printf '%s' "$runs" | jq -r 'if (.workflow_runs|type)=="array" then "yes" else "no" end' 2>/dev/null)
inflight=unreadable
if [ "$has_runs" = "yes" ]; then
  inflight=$(printf '%s' "$runs" | jq -r '[.workflow_runs[] | select(.status=="queued" or .status=="in_progress")] | length')
fi

if [ "$inflight" = "unreadable" ]; then
  decision=api-unreadable
elif [ "$inflight" -gt 0 ]; then
  decision=in-flight
elif [ "$age_min" -le "$WINDOW_MIN" ]; then
  decision=inside-window
else
  decision=stale
fi

echo "last_success: $last"
echo "age_minutes: $age_min (window $WINDOW_MIN)"
echo "runs_in_flight: $inflight"
echo "decision: $decision"

# in-flight and api-unreadable leave main alone on purpose: a stamp commit during a collector run can
# make that run's own push be rejected, and a rejected push is exactly the failure this evening was
# made of. The absence of a commit here is a decision, not a failure.
if [ "$decision" = "in-flight" ] || [ "$decision" = "api-unreadable" ]; then
  echo "main left alone: $decision is a state where a collector may be running, so no stamp is committed"
  exit 0
fi

# an idle floor should not commit on every wake: skip when the last stamp is under an hour old and the
# decision has not changed. A stale decision always commits, because it dispatches.
prev=$(git show "origin/main:$STAMP" 2>/dev/null)
prev_decision=$(printf '%s' "$prev" | jq -r '.decision // ""' 2>/dev/null)
prev_checked=$(printf '%s' "$prev" | jq -r '.checked_at // ""' 2>/dev/null)
prev_epoch=$(printf '%s' "$prev_checked" | jq -Rr 'fromdate? // empty' 2>/dev/null)
if [ -n "$prev_epoch" ]; then
  stamp_age=$(( ( $(date -u +%s) - prev_epoch ) / 60 ))
  if [ "$stamp_age" -lt 60 ] && [ "$prev_decision" = "$decision" ] && [ "$decision" != "stale" ]; then
    echo "stamp is ${stamp_age}m old and the decision is unchanged ($decision); not committing"
    exit 0
  fi
fi

started_by=none
if [ "$decision" = "stale" ]; then
  line="dispatched $(date -Iseconds) by forms floor, last success $last, ${age_min}m old"
  if [ "$DRY_RUN" = "1" ]; then
    echo "DRY_RUN: would write forms-recheck.trigger: $line"
    if [ -n "${GITHUB_TOKEN:-}" ]; then
      echo "DRY_RUN: would start forms-recheck.yml by workflow_dispatch"
    else
      echo "DRY_RUN: would start forms-recheck.yml by the trigger push (no token in this shell)"
    fi
  else
    cat > forms-recheck.trigger <<EOF
# Dispatch signal for forms-recheck.yml. The workflow reads none of it and only watches this path.
$line
EOF
    git add forms-recheck.trigger
    if start_workflow forms-recheck.yml; then
      started_by=workflow_dispatch
      echo "started: forms-recheck.yml by workflow_dispatch - the trigger push cannot start it from CI"
    else
      rc=$?
      if [ "$rc" = "2" ]; then
        started_by=push
        echo "started: forms-recheck.yml by the trigger push (no token in this shell)"
      else
        started_by=dispatch-failed
        echo "FAIL the sweep was not started: the push cannot start it from CI and the dispatch call failed"
      fi
    fi
  fi
fi

stamp_json=$(cat <<EOF
{
 "checked_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
 "decision": "$decision",
 "age_minutes": $age_min,
 "window_minutes": $WINDOW_MIN,
 "last_success": "$last",
 "runs_in_flight": "$inflight",
 "dispatched": $([ "$decision" = stale ] && echo true || echo false),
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

if ! git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "forms: the floor says $decision (last success $last, ${age_min}m old)"; then
  echo "note: nothing to commit, the floor's own stamp is unchanged"
fi
push_main || { echo "FAIL push"; exit 1; }
echo "stamped: $decision"
exit 0
