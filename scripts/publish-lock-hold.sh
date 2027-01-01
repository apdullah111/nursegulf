#!/bin/bash
# publish-lock-hold.sh - wait out a publish before pushing to main, but never drop the carry.
#
# WHY (main, 28 December 2026). Twice today a floor lane pushed to main while a publish was
# mid-flight. The publish reads main, writes its assets commit to main, then checks main again; a
# push in that window makes the tree "1 behind, 1 ahead" and the publisher stops, correctly, rather
# than merging or forcing. The site ends a generation apart for ten minutes and someone has to
# reconcile by hand. Holding the carry for the length of the publish removes the race without
# teaching the publisher to merge.
#
# THREE RULES, and each one exists because a hold that can outlive its reason is how a feed goes
# stale:
#   1. HOLD ONLY WHILE THE LOCK IS LIVE. A lock older than --max-age is a lock nobody is holding -
#      a killed publish leaves the file behind - so it is treated as stale and the carry proceeds.
#   2. A HELD CARRY IS NEVER DROPPED. It waits, then runs. If the wait reaches --max-wait the carry
#      still runs: a delay is visible in the record, a dropped carry is invisible until a reader
#      sees a stale feed.
#   3. DATA PAST ITS OWN BOUND OUTRANKS THE LOCK. Given --data-age and --data-bound, a feed already
#      at or past its staleness bound does not wait at all: a stale jobs or courses feed is
#      reader-facing, and two hosts a generation apart for ten minutes is not.
#
# Two sources, and the newest live one wins: --lock-file for a lane on the publisher's own box, and
# --lock-ref <remote> <ref> for a lane in another sandbox, where the lock is a ref in the repository
# written by the publisher (scripts/publish-lock-ref.sh). The ref's age is its commit date, so a
# publish that dies without clearing it leaves a lock that goes stale on the same --max-age.
#
#   bash scripts/publish-lock-hold.sh --lock-file /tmp/nursegulf-publish.lock \
#        --data-age 900 --data-bound 300 --record /tmp/floor-hold.json
#
# Exit 0 always: this is a wait, not a gate. A publish lock must never be able to stop a feed.
set -u

lock_file=/tmp/nursegulf-publish.lock
lock_remote=""
lock_refname=""
max_wait=900      # seconds a held carry waits for a live lock before going anyway
# THE WAIT IS A BOUND, NOT A GIVE-UP (30 December 2026, main). It was 180, which meant a floor that
# arrived nine minutes into a ten-minute publish waited three and then carried - the exact collision
# this file exists to prevent, and raising max_age alone would have made the lock honest while the
# wait still gave up. 900 covers the slowest publish measured (630s) with a third again in hand; the
# cost is a floor delayed up to fifteen minutes on a rare collision, against a shortest cadence of
# four hours.
#
# THE NUMBER LIVES IN ONE PLACE, AND THAT IS NOW CHECKED RATHER THAN CLAIMED (31 December 2026). The
# 30 December change fixed this file and its comment said callers no longer pass --max-wait. They did:
# all five dispatch scripts still passed --max-wait 180 --max-age 720, so for a day the repository
# asserted a fact about itself that was false and every floor kept giving up at three minutes. The
# flags are stripped from all five, and scripts/check-floor-holds.mjs now FAILS if any script that
# calls this helper passes --max-wait or --max-age, so a reintroduced flag is caught by the build
# rather than by a reader of this comment. The grep that proves it today:
#   grep -rn 'publish-lock-hold.sh' scripts/ | xargs grep -l 'max-wait\|max-age'   -> no matches
# Write this kind of sentence from the diff, never from the intention.
max_age=1800      # a lock older than this is stale: nobody is holding it
# THE NUMBER LIVES HERE, ONCE (30 December 2026, main). It was 720, and five dispatch scripts and
# eight workflow steps each passed their own copy of it, so the bound was written in nine places and
# a publish running longer than 720s read as abandoned to every floor waiting on it. 1800 is three
# times the slowest publish measured that day (630s: lock 11:22:21 to PUBLISH COMPLETE 11:31:52) and
# still short enough that a lock nobody holds reads stale within half an hour. Callers no longer pass
# --max-age: change the bound here and every floor and workflow takes it.
data_age=""
data_bound=""
record=""
poll=2
floor_name=$(basename "${0:-publish-lock-hold.sh}")

while [ $# -gt 0 ]; do
  case "$1" in
    --lock-file) lock_file=${2:-}; shift 2;;
    --lock-ref)  lock_remote=${2:-}; lock_refname=${3:-}; shift 3;;
    --max-wait)  max_wait=${2:-180}; shift 2;;
    --max-age)   max_age=${2:-1800}; shift 2;;
    --data-age)  data_age=${2:-}; shift 2;;
    --data-bound) data_bound=${2:-}; shift 2;;
    --record)    record=${2:-}; shift 2;;
    --floor-name) floor_name=${2:-}; shift 2;;
    --poll)      poll=${2:-2}; shift 2;;
    *) echo "publish-lock-hold: unknown argument $1" >&2; exit 0;;
  esac
done

now=$(date +%s)
say() { echo "publish-lock-hold: $*"; }
say "bounds: max_age=${max_age}s max_wait=${max_wait}s"

# The live lock, as "<seconds old>" or empty. Two sources, newest wins.
lock_age=""
lock_src=""
if [ -n "$lock_file" ] && [ -e "$lock_file" ]; then
  m=$(stat -c %Y "$lock_file" 2>/dev/null || echo 0)
  if [ "$m" -gt 0 ]; then lock_age=$(( now - m )); lock_src="file:$lock_file"; fi
fi

# The ref lock: a lane in another sandbox cannot see this box's /tmp, and those are the pushes that
# actually collided. Read its age through the same script the publisher writes it with.
if [ -n "$lock_remote" ] && [ -n "$lock_refname" ]; then
  ref_age=$(bash "$(dirname "$0")/publish-lock-ref.sh" age "$lock_remote" "$lock_refname" 2>/dev/null | head -1)
  if [ -n "$ref_age" ] && [ "$ref_age" -ge 0 ] 2>/dev/null; then
    if [ -z "$lock_age" ] || [ "$ref_age" -lt "$lock_age" ]; then
      lock_age=$ref_age; lock_src="ref:$lock_refname"
    fi
  fi
fi

if [ -z "$lock_age" ]; then
  say "no publish in progress (consulted file ${lock_file}${lock_refname:+ and ref ${lock_refname}}) - carrying"
  [ -n "$record" ] && printf '{"held":false,"reason":"no-lock","consulted":"file:%s ref:%s","at":"%s"}\n' "$lock_file" "${lock_refname:-none}" "$(date -Is)" > "$record"
  exit 0
fi

if [ "$lock_age" -ge "$max_age" ]; then
  say "lock is STALE (${lock_age}s old, from ${lock_src}, max ${max_age}s) - nobody is holding it, carrying"
  [ -n "$record" ] && printf '{"held":false,"reason":"stale-lock","lock_age_s":%s,"lock_src":"%s","at":"%s"}\n' "$lock_age" "$lock_src" "$(date -Is)" > "$record"
  exit 0
fi

# Rule 3: reader-facing data past its bound does not wait.
if [ -n "$data_age" ] && [ -n "$data_bound" ] && [ "$data_age" -ge "$data_bound" ]; then
  say "data is ${data_age}s old against a ${data_bound}s bound - carrying now, the publish waits instead (lock seen in ${lock_src})"
  [ -n "$record" ] && printf '{"held":false,"reason":"data-past-bound","data_age_s":%s,"bound_s":%s,"lock_age_s":%s,"lock_src":"%s","at":"%s"}\n' "$data_age" "$data_bound" "$lock_age" "$lock_src" "$(date -Is)" > "$record"
  exit 0
fi

# THE LOCK IS RE-READ IN BOTH PLACES, EVERY POLL (31 December 2026). The first check above read the
# file and the ref; the loop re-read only the FILE. A lane in another sandbox has no
# /tmp/nursegulf-publish.lock - its lock is the ref - so the loop's first poll found no file, decided
# the lock had been cleared, and carried two seconds into a live publish while writing "lock-cleared"
# into its record. Two floor stamps landed on main at 03:37:18Z and 03:37:25Z inside a publish that
# then refused. The guard was present, ran, and could not see the thing it was guarding against.
_ref_age() {
  bash "$(dirname "$0")/publish-lock-ref.sh" age "$lock_remote" "$lock_refname" 2>/dev/null | head -1
}

# Rule 1 and 2: wait while it is live, bounded, then carry anyway.
start=$now
deadline=$(( now + max_wait ))
while :; do
  sleep "$poll"
  now=$(date +%s)
  live_age=""
  live_src=""
  if [ -n "$lock_file" ] && [ -e "$lock_file" ]; then
    m=$(stat -c %Y "$lock_file" 2>/dev/null || echo 0)
    if [ "$m" -gt 0 ]; then live_age=$(( now - m )); live_src="file:$lock_file"; fi
  fi
  if [ -n "$lock_remote" ] && [ -n "$lock_refname" ]; then
    ref_age=$(_ref_age)
    if [ -n "$ref_age" ] && [ "$ref_age" -ge 0 ] 2>/dev/null; then
      if [ -z "$live_age" ] || [ "$ref_age" -lt "$live_age" ]; then live_age=$ref_age; live_src="ref:$lock_refname"; fi
    fi
  fi
  if [ -z "$live_age" ]; then
    say "held $(( now - start ))s and the publish lock is gone (was ${lock_src}) - carrying now"
    [ -n "$record" ] && printf '{"held":true,"reason":"lock-cleared","held_s":%s,"lock_age_s":%s,"lock_src":"%s","at":"%s"}\n' "$(( now - start ))" "$lock_age" "$lock_src" "$(date -Is)" > "$record"
    exit 0
  fi
  if [ "$live_age" -ge "$max_age" ]; then
    say "lock went stale while waiting (${live_age}s old, from ${live_src}) - carrying after $(( now - start ))s"
    break
  fi
  if [ "$now" -ge "$deadline" ]; then
    # A CAP-REACHED CARRY IS NOT QUIET (31 December 2026, main). Reaching the cap means a publish and a
    # floor collided and the floor went anyway: that is the event that puts a stamp on main under a
    # publisher, and it deserves a line naming both sides rather than a carry that looks ordinary.
    say "CAP-REACHED: ${floor_name} is carrying while a publish still holds the lock (${live_age}s old, from ${live_src}) after holding $(( now - start ))s - a floor and a publish collided"
    [ -n "$record" ] && printf '{"held":true,"reason":"cap-reached","floor":"%s","held_s":%s,"cap_s":%s,"lock_age_s":%s,"lock_src":"%s","at":"%s"}\n' "$floor_name" "$(( now - start ))" "$max_wait" "$live_age" "$live_src" "$(date -Is)" > "$record"
    exit 0
  fi
done
[ -n "$record" ] && printf '{"held":true,"reason":"lock-went-stale","held_s":%s,"lock_src":"%s","at":"%s"}\n' "$(( $(date +%s) - start ))" "$live_src" "$(date -Is)" > "$record"
exit 0
