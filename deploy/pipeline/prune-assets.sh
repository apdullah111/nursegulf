#!/bin/bash
# Keep several builds' hashed assets on the site so a deploy never publishes HTML
# whose chunks are already gone. Sweep by age, not by build, and stop well under
# the 1 GB Pages cap. usage: prune-assets.sh <tree-dir> [cap-bytes]
set -uo pipefail
TREE=${1:?tree dir}; CAP=${2:-300000000}
cd "$TREE/assets" 2>/dev/null || { echo "no assets dir"; exit 0; }
total=$(du -sb . | cut -f1)
echo "== assets before: $(du -sh . | cut -f1) in $(ls | wc -l) files (cap $((CAP/1000000)) MB)"
if [ "$total" -le "$CAP" ]; then echo "== under cap, nothing swept"; exit 0; fi
while [ "$total" -gt "$CAP" ]; do
  oldest=$(ls -t | tail -1); [ -z "$oldest" ] && break
  rm -f -- "$oldest"
  total=$(du -sb . | cut -f1)
done
echo "== assets after: $(du -sh . | cut -f1) in $(ls | wc -l) files"
