#!/bin/bash
# test-lock-across-restart.sh - prove the publish lock is never released by the publisher's restart.
#
# WHY (main, 2 January 2027). A rejected push makes deploy-publish.sh rebase and exec itself. The old
# restart ran `exec 9>&-` first, which releases the flock, so between that line and the restarted
# process taking the lock again the publish held nothing. On 2 January a floor waited twelve minutes on
# that lock and carried the moment it vanished. The fix keeps fd 9 open across the exec and adopts the
# lock in the restarted process. Proving it needs a real restart, so this builds one.
#
# WHAT IT RUNS. Not a copy of the lock code: the block between the sentinels in the shipped publisher,
# and the publisher's own restart line, extracted by awk at test time. If the sentinels move or the
# restart line changes shape, extraction fails and this reports NOT-RUN - it cannot quietly test a
# stale copy of the thing it claims to test.
#
# BOTH WAYS. A check that only ever passes is not a check. The same harness runs twice:
#   GREEN  - the shipped shape: a waiter blocked on flock must NOT get the lock until the harness exits.
#   RED    - the old shape, with `exec 9>&-` put back in front of the restart line: the waiter MUST get
#            the lock mid-restart. If the red case does not go red, the instrument is blind and this
#            fails, whatever the green case said.
#
# SAFETY. It never touches /tmp/nursegulf-publish.lock: LOCK_FILE in the publisher is overridable
# through PUBLISH_LOCK_FILE and this sets it to a private path. It refuses to run while a publisher
# process is alive.
set -u

PUB=${1:-deploy/publishers/deploy-publish.sh}
[ -f "$PUB" ] || { echo "NOT-RUN: no publisher at $PUB"; exit 2; }

if pgrep -fa 'deploy-publish\.sh' 2>/dev/null | grep -v test-lock-across-restart >/dev/null; then
  echo "NOT-RUN: a publish is alive; this test owns a lock path for its duration and will not run beside one"
  pgrep -fa 'deploy-publish\.sh' | head -3
  exit 2
fi

WORK=$(mktemp -d /tmp/locktest.XXXXXX)
LOCKFILE=$WORK/publish.lock
HLOG=$WORK/harness.log
WLOG=$WORK/watcher.log
trap 'rm -rf "$WORK"' EXIT

# ---- extract the shipped bytes -------------------------------------------------------------------
awk '/--- lock: take-or-adopt/{f=1;next} /--- end lock: take-or-adopt/{f=0} f' "$PUB" > "$WORK/block.sh"
if [ ! -s "$WORK/block.sh" ]; then
  echo "NOT-RUN: the take-or-adopt block is not in $PUB (sentinels missing or renamed)"; exit 2
fi
for want in 'PUBLISH_LOCK_HELD' 'flock -n 9' 'LOCK_OWN_INODE'; do
  grep -q -- "$want" "$WORK/block.sh" || { echo "NOT-RUN: the extracted block has no '$want' - it is not the lock block"; exit 2; }
done
n_exec=$(grep -c 'exec bash "\$0"' "$PUB")
[ "$n_exec" = 1 ] || { echo "NOT-RUN: expected exactly one restart line in $PUB, found $n_exec"; exit 2; }
EXECLINE=$(grep 'exec bash "\$0"' "$PUB")
echo "extracted: $(wc -l < "$WORK/block.sh") lines of lock block, and the restart line:"
echo "  $EXECLINE"

# The shipped file must not close the lock fd on the way into the restart. This is the defect stated
# as a fact about the file, and it is checked separately from the timing so a regression names itself.
if grep -qE '^[[:space:]]*exec 9>&-' "$PUB"; then
  echo "FAIL: $PUB still closes the lock fd before the restart ('exec 9>&-'), so the lock is released there"
  GREP_VERDICT=FAIL
else
  GREP_VERDICT=PASS
fi

# ---- the harness: the shipped block, then the shipped restart line --------------------------------
build_harness() { # $1 = output, $2 = red|green
  {
    echo '#!/bin/bash'
    echo 'set -u'
    echo 'PUB_RUN_ID=test-$$; export PUB_RUN_ID; PUBLISH_RUN_ID=$PUB_RUN_ID'
    echo 'ATTEMPT=1'
    echo 'DIST=; TREE=; MSG='
    cat "$WORK/block.sh"
    echo 'if [ "${HARNESS_RESTARTED:-0}" = 1 ]; then'
    echo '  echo "ADOPTED at=$(date +%s%N) inode=${LOCK_OWN_INODE:-none} held=1"'
    echo '  sleep 0.6'
    echo '  echo "RELEASING at=$(date +%s%N)"'
    echo '  exit 0'
    echo 'fi'
    echo 'echo "HOLDING at=$(date +%s%N) inode=${LOCK_OWN_INODE:-none} held=0"'
    echo 'sleep 0.6'
    echo 'echo "RESTARTING at=$(date +%s%N)"'
    # The restarted process is marked by its own variable, not by PUBLISH_LOCK_HELD: in the red case the
    # marker that says "I hold the lock" is exactly what the old code did not have.
    echo 'HARNESS_RESTARTED=1; export HARNESS_RESTARTED'
    # Red is the old shape: close the lock fd, and restart with no held-lock marker at all.
    if [ "$2" = red ]; then echo 'PUBLISH_LOCK_HELD=0; export PUBLISH_LOCK_HELD'; echo 'exec 9>&-'; fi
    echo "$EXECLINE"
    echo 'echo "EXEC-DID-NOT-HAPPEN" >&2; exit 3'
  } > "$1"
}

run_case() { # $1 = red|green
  local mode=$1
  : > "$HLOG"; : > "$WLOG"; rm -f "$LOCKFILE"
  build_harness "$WORK/harness-$mode.sh" "$mode"
  PUBLISH_LOCK_FILE=$LOCKFILE bash "$WORK/harness-$mode.sh" > "$HLOG" 2>&1 &
  local hpid=$!
  local i
  for i in $(seq 1 300); do grep -q HOLDING "$HLOG" 2>/dev/null && break; sleep 0.01; done
  # A waiter that BLOCKS on the lock. It returns the instant the lock is free, which is exactly the
  # moment a floor would carry: no polling interval to miss a short gap.
  ( exec 8>>"$LOCKFILE"; if flock -w 10 8; then echo "GOT at=$(date +%s%N)" >> "$WLOG"; else echo "NEVER at=$(date +%s%N)" >> "$WLOG"; fi ) &
  local wpid=$!
  wait $hpid; local hrc=$?
  wait $wpid
  CASE_RC=$hrc
}

ns() { sed -n "s/.*$1 at=\([0-9]*\).*/\1/p" "$2" | head -1; }

judge() { # $1 = mode ; sets CASE_VERDICT and CASE_WHY
  local mode=$1
  local hold rest adopt rel got
  hold=$(ns HOLDING "$HLOG"); rest=$(ns RESTARTING "$HLOG")
  adopt=$(ns ADOPTED "$HLOG"); rel=$(ns RELEASING "$HLOG")
  got=$(ns GOT "$WLOG")
  CASE_VERDICT=FAIL
  if [ -z "$got" ]; then
    CASE_WHY="the waiter never got the lock at all - it cannot see the lock, so it proves nothing (hold=$hold rest=$rest)"
    return
  fi
  if [ "$mode" = green ]; then
    # Green must run to the end, and the waiter must get in only after the release line.
    if [ -z "$hold" ] || [ -z "$rest" ] || [ -z "$rel" ]; then
      CASE_WHY="the harness did not run to the end (hold=$hold rest=$rest release=$rel) - rc=$CASE_RC"; return
    fi
    if [ "$got" -gt "$rel" ]; then
      CASE_VERDICT=PASS; CASE_WHY="the waiter got the lock only after the harness released it at exit"
    else
      CASE_WHY="the waiter got the lock DURING the run (got=$got, restart=$rest, release=$rel) - the lock was free across the restart"
    fi
  else
    # Red only has to show the gap: the waiter was blocked while the first process held the lock, so a
    # GOT later than RESTARTING means it acquired it in the window the restart opened. The restarted
    # process then usually stops on that lock - which is the second half of the same defect.
    if [ -z "$rest" ]; then
      CASE_WHY="the harness never reached the restart (hold=$hold) - rc=$CASE_RC"; return
    fi
    if [ "$got" -gt "$rest" ]; then
      CASE_VERDICT=PASS
      if [ -n "$rel" ]; then
        CASE_WHY="the old shape let the waiter in mid-restart, as it must for this test to mean anything"
      else
        CASE_WHY="the old shape let the waiter in mid-restart, and the restarted process then could not take the lock it had just given away (rc=$CASE_RC)"
      fi
    else
      CASE_WHY="the old shape did NOT let the waiter in (got=$got, restart=$rest) - the instrument cannot see the defect it is meant to catch"
    fi
  fi
}

echo
echo "== RED: the old shape (exec 9>&- before the restart)"
run_case red; judge red
echo "  $CASE_VERDICT: $CASE_WHY"
RED=$CASE_VERDICT; RED_WHY=$CASE_WHY

echo
echo "== GREEN: the shipped shape"
run_case green; judge green
echo "  $CASE_VERDICT: $CASE_WHY"
GREEN=$CASE_VERDICT; GREEN_WHY=$CASE_WHY
if [ "$GREEN" = PASS ]; then
  if grep -q 'came across the restart on fd 9' "$HLOG"; then
    echo "  adopt branch: taken (the restarted process adopted the inherited fd 9)"
  else
    echo "  adopt branch: NOT taken - the restarted process took the lock the ordinary way:"
    grep -E 'WARN|inherited' "$HLOG" | head -3 | sed 's/^/    /'
    GREEN=FAIL
  fi
fi

echo
echo "== file check: no 'exec 9>&-' in $PUB: $GREP_VERDICT"

if [ "$GREP_VERDICT" = PASS ] && [ "$GREEN" = PASS ] && [ "$RED" = PASS ]; then
  echo "RESULT: PASS - the lock is held across the restart, and the same test still catches the old shape"
  exit 0
fi
echo "RESULT: FAIL - green=$GREEN red=$RED file=$GREP_VERDICT"
[ "$GREEN" = FAIL ] && echo "  green: $GREEN_WHY"
[ "$RED" = FAIL ] && echo "  red:   $RED_WHY"
exit 1
