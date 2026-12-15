#!/bin/sh
# run.sh <logfile> <tail-lines> <command...>
# Runs the command WITHOUT a pipeline so its real status is never replaced by a pager's,
# then prints the tail of its output and the status as the last line.
out=$1; lines=$2; shift 2
"$@" > "$out" 2>&1
st=$?
tail -n "$lines" "$out"
printf 'TOOL_EXIT=%s | %s\n' "$st" "$*"
