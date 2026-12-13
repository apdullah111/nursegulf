#!/bin/sh
# uptime probe: home, entry, interview, consecutive_fail. State in /tmp/ng/uptime/state
S=/tmp/ng/uptime/state
HOST=https://nursegulf.pages.dev
ts=$(date -Iseconds)
home=$(curl -s -o /tmp/ng/uptime/home.html -w '%{http_code}' "$HOST/?cb=$(date +%s)")
entry=$(grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' /tmp/ng/uptime/home.html | head -1)
ecode=$(curl -s -o /dev/null -w '%{http_code}' "$HOST/$entry?cb=$(date +%s)")
iview=$(curl -s -o /dev/null -w '%{http_code}' "$HOST/interview/?cb=$(date +%s)")
if [ "$home" = "200" ] && [ "$iview" = "200" ] && [ "$ecode" = "200" ]; then
  fail=0
else
  fail=$(cat "$S" 2>/dev/null || echo 0); fail=$((fail+1))
fi
echo "$fail" > "$S"
echo "probe $ts host=$HOST home=$home entry=$entry entry_code=$ecode interview=$iview consecutive_fail=$fail"
