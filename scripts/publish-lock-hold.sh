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
# The lock read here is the publisher's own local file, /tmp/nursegulf-publish.lock. That is what a
# lane sharing this box can see. A lock visible to a lane in another sandbox needs a ref in the repo
# (refs/publish-lock written by the publisher), which is the next step and is NOT implemented here -
# this script takes --lock-file so that change needs no edit to the callers.
#
#   bash scripts/publish-lock-hold.sh --lock-file /tmp/nursegulf-publish.lock \
#        --max-wait 180 --max-age 720 --data-age 900 --data-bound 300 --record /tmp/floor-hold.json
#
# Exit 0 always: this is a wait, not a gate. A publish lock must never be able to stop a feed.
set -u

lock_file=/tmp/nursegulf-publish.lock
max_wait=180      # seconds the carry will wait before going anyway
max_age=720       # a lock older than this is stale: nobody is holding it
data_age=""
data_bound=""
record=""
poll=2

while [ $# -gt 0 ]; do
  case "$1" in
    --lock-file) lock_file=${2:-}; shift 2;;
    --max-wait)  max_wait=${2:-180}; shift 2;;
    --max-age)   max_age=${2:-720}; shift 2;;
    --data-age)  data_age=${2:-}; shift 2;;
    --data-bound) data_bound=${2:-}; shift 2;;
    --record)    record=${2:-}; shift 2;;
    --poll)      poll=${2:-2}; shift 2;;
    *) echo "publish-lock-hold: unknown argument $1" >&2; exit 0;;
  esac
done

now=$(date +%s)
say() { echo "publish-lock-hold: $*"; }

# The live lock, as "<seconds old>" or empty. Two sources, newest wins.
lock_age=""
lock_src=""
if [ -n "$lock_file" ] && [ -e "$lock_file" ]; then
  m=$(stat -c %Y "$lock_file" 2>/dev/null || echo 0)
  if [ "$m" -gt 0 ]; then lock_age=$(( now - m )); lock_src="file:$lock_file"; fi
fi

if [ -z "$lock_age" ]; then
  say "no publish in progress - carrying"
  [ -n "$record" ] && printf '{"held":false,"reason":"no-lock","at":"%s"}\n' "$(date -Is)" > "$record"
  exit 0
fi

if [ "$lock_age" -ge "$max_age" ]; then
  say "lock is STALE (${lock_age}s old, max ${max_age}s) - nobody is holding it, carrying"
  [ -n "$record" ] && printf '{"held":false,"reason":"stale-lock","lock_age_s":%s,"at":"%s"}\n' "$lock_age" "$(date -Is)" > "$record"
  exit 0
fi

# Rule 3: reader-facing data past its bound does not wait.
if [ -n "$data_age" ] && [ -n "$data_bound" ] && [ "$data_age" -ge "$data_bound" ]; then
  say "data is ${data_age}s old against a ${data_bound}s bound - carrying now, the publish waits instead"
  [ -n "$record" ] && printf '{"held":false,"reason":"data-past-bound","data_age_s":%s,"bound_s":%s,"lock_age_s":%s,"at":"%s"}\n' "$data_age" "$data_bound" "$lock_age" "$(date -Is)" > "$record"
  exit 0
fi

# Rule 1 and 2: wait while it is live, bounded, then carry anyway.
start=$now
deadline=$(( now + max_wait ))
while :; do
  sleep "$poll"
  now=$(date +%s)
  if [ -n "$lock_file" ] && [ -e "$lock_file" ]; then
    m=$(stat -c %Y "$lock_file" 2>/dev/null || echo 0)
    age=$(( now - m ))
    if [ "$age" -ge "$max_age" ]; then
      say "lock went stale while waiting (${age}s old) - carrying after $(( now - start ))s"
      break
    fi
  else
    say "held $(( now - start ))s while a publish held the lock - carrying now"
    [ -n "$record" ] && printf '{"held":true,"reason":"lock-cleared","held_s":%s,"lock_age_s":%s,"at":"%s"}\n' "$(( now - start ))" "$lock_age" "$(date -Is)" > "$record"
    exit 0
  fi
  if [ "$now" -ge "$deadline" ]; then
    say "held $(( now - start ))s and the lock is still live - carrying anyway, a carry is never dropped"
    [ -n "$record" ] && printf '{"held":true,"reason":"cap-reached","held_s":%s,"cap_s":%s,"lock_age_s":%s,"at":"%s"}\n' "$(( now - start ))" "$max_wait" "$lock_age" "$(date -Is)" > "$record"
    exit 0
  fi
done
[ -n "$record" ] && printf '{"held":true,"reason":"lock-went-stale","held_s":%s,"at":"%s"}\n' "$(( now - start ))" "$(date -Is)" > "$record"
exit 0
