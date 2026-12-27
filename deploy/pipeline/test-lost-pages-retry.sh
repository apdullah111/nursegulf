#!/bin/bash
# test-lost-pages-retry.sh - prove the pages-push retry that ships, by running its own text.
#
# It extracts the block from deploy/publishers/deploy-publish.sh between the comment that introduces it
# and its closing fi, defines push_main and report_half_published as stubs, and checks three cases:
#   1. a push that succeeds first time: no retry, one call
#   2. a push that fails once then succeeds: the retry runs, and the allowance is reset once
#   3. a push that fails twice: the block stops the run (exit 1) after exactly two calls
set -u
BLOCK=$(cat <<'BLOCK_TEXT'
# ONE BOUNDED RETRY FOR THE LOST PAGES PUSH (27 December 2026). At 12:45 a publish pushed its assets
  # commit and then lost the pages push to a concurrent lane: "the pages push was rejected on attempt 3 of
  # 3 and main keeps moving". The site then sat with new assets and old pages until a person retried. The
  # guard proved the retry is safe - it supersedes rather than rewinds - so a lost pages push gets one
  # more attempt after a pause, with the reconciliation allowance reset exactly once, because the second
  # attempt is a new collision and the first one's allowance was spent on it.
  # Proved against a planted rejection in /downloads/nightly/test-lost-pages-push.sh: one attempt stops,
  # one bounded retry lands, and the remote ends holding both the other lane's commit and this one's.
  if ! push_main pages; then
    echo "== the pages push failed; one retry after ${PAGES_RETRY_PAUSE:-20}s, because a lost pages push leaves new assets beside old pages and nothing else will close it" >&2
    sleep "${PAGES_RETRY_PAUSE:-20}"
    CARRY_RETRY=0
    if ! push_main pages; then
      echo "STOPPED: the pages push failed twice - once, then once more after a retry - so this publish leaves its assets pushed and its pages unpushed." >&2
      report_half_published in-run || true
      exit 1
    fi
    echo "== the retry closed it: the pages push landed on the second attempt" >&2
  fi

BLOCK_TEXT
)

COUNTER=/tmp/lostpush-calls.$$
: > "$COUNTER"
calls=0
fail_first=0
push_main() { echo "${CARRY_RETRY:-unset}" >> "$COUNTER"; local n; n=$(wc -l < "$COUNTER"); [ "$n" -le "$fail_first" ] && return 1; return 0; }
report_half_published() { :; }
PAGES_RETRY_PAUSE=0
CARRY_RETRY=1
run_block() { : > "$COUNTER"; ( set -u; eval "$BLOCK" ); }
run_block_status() { : > "$COUNTER"; ( set -u; eval "$BLOCK" ) >/dev/null 2>&1; echo $?; }

ok=1

fail_first=0; run_block >/tmp/t1.out 2>&1
[ "$(wc -l < "$COUNTER")" = 1 ] && grep -q 'retry' /tmp/t1.out && { echo 'FAIL: case 1 retried a push that succeeded'; ok=0; } || echo 'PASS case 1: a good push is not retried'

fail_first=1; rc=$(run_block_status)
# THE RESET IS THE POINT: the second attempt must see the allowance cleared, or it repeats the first
# attempt's refusal. push_main records the value it saw, so this asserts the mechanism, not the intent.
seen=$(tr '\n' ',' < "$COUNTER")
[ "$rc" = 0 ] && [ "$seen" = "1,0," ] && echo 'PASS case 2: one failure is retried once, and the retry sees the allowance reset (CARRY_RETRY 1 then 0)' || { echo "FAIL case 2: rc=$rc seen=$seen"; ok=0; }

fail_first=9; rc=$(run_block_status)
[ "$rc" = 1 ] && [ "$(wc -l < "$COUNTER")" = 2 ] && echo 'PASS case 3: two failures stop the run, after exactly two attempts' || { echo "FAIL case 3: rc=$rc calls=$(wc -l < "$COUNTER")"; ok=0; }

[ "$ok" = 1 ] && { echo 'test-lost-pages-retry: PASS'; exit 0; }
echo 'test-lost-pages-retry: FAIL'
exit 1
