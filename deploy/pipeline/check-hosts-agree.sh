#!/bin/bash
# Do the two hosts serve the same site?
#
# A publish used to declare success when its push returned 0. Twice on 11 Dec that left the two
# hosts on different builds with EXIT=0, and each time the only thing that noticed was a person
# measuring the other host. This reads what a reader receives and refuses the publish if the two
# origins disagree.
#
# Why a bounded retry rather than one read: pages.dev is built by Cloudflare from the cf-root branch,
# and that build lands two to three minutes after the push. Measured on 11 Dec: three different entry
# chunks served in four minutes after one publish. A single same-breath comparison inside that window
# reports a disagreement that is not one - which is how this week produced four false readings from
# three lanes. So pages.dev is polled until it catches up, and the failure message says how long it
# was given, because "slow" and "wrong" look identical from a bare non-zero exit.
#
# What is compared, and why not the HTML: two builds of one source produce different hashed asset
# names, so the markup never matches byte for byte. The text a reader sees does. Feeds are compared
# as rows with their own stamp removed, because each build stamps its own generated_at.
#
# usage: check-hosts-agree.sh [--attempts N] [--sleep S]
set -uo pipefail
REF=${REF:-https://apdullah111.github.io/nursegulf}
CF=${CF:-https://nursegulf.pages.dev}
ATTEMPTS=${ATTEMPTS:-12}
SLEEP=${SLEEP:-15}
while [ $# -gt 0 ]; do
  case "$1" in
    --attempts) ATTEMPTS=$2; shift 2;;
    --sleep) SLEEP=$2; shift 2;;
    *) echo "unknown argument: $1" >&2; exit 2;;
  esac
done
ROUTES=${ROUTES:-"/ /interview/dar-al-fouad/ /diplomas/ /courses/ /forms/"}
FEEDS=${FEEDS:-"courses events"}
# Files that must be identical on both hosts and that a crawler can fetch inside the build window.
FILES=${FILES:-"sitemap.xml 9f17365a7c1dde671d73b1e5e5286d9b.txt interview/bank.json"}
# A file the publish must CARRY and never rebuild, checked against the tree it just published. The two
# hosts agreeing does not prove the right file reached either of them: on 11 Dec both were consistent
# with a stale copy that a second writer had put there. Pairs are "served-path:local-path".
TREE_FILES=${TREE_FILES:-"jobs/demonstrator/index.json"}

page_text_hash() {
  curl -sL -m 30 "$1?cb=$2" | python3 -c '
import sys, re
h = sys.stdin.read()
h = re.sub(r"<script.*?</script>", " ", h, flags=re.S)
h = re.sub(r"<style.*?</style>", " ", h, flags=re.S)
h = re.sub(r"<[^>]+>", " ", h)
t = " ".join(h.split())
# A page that prints its own generation time ("updated 11:38") differs between two builds of one
# source by exactly that token. Everything else a reader sees must match, so the clock goes and the
# numbers stay: a row count that moved is a disagreement, a stamp that moved is not.
t = re.sub(r"\b\d{1,2}:\d{2}(:\d{2})?\b", "T", t)
t = re.sub(r"\b\d{4}-\d{2}-\d{2}T?[0-9:+.-]*", "T", t)
print(__import__("hashlib").sha256(t.encode()).hexdigest()[:16], len(t))
'
}

file_hash() {
  curl -sL -m 30 "$1?cb=$2" | python3 -c '
import sys, hashlib
b = sys.stdin.buffer.read()
print(hashlib.sha256(b).hexdigest()[:16] if b else "EMPTY 0", len(b))
'
}

feed_hash() {
  curl -sL -m 30 "$1?cb=$2" | python3 -c '
import sys, json, hashlib
raw = sys.stdin.read()
try:
    d = json.loads(raw)
except Exception:
    print("UNREADABLE 0")   # a feed that does not parse is a disagreement, not a crash
    sys.exit(0)
rows = d.get("courses") or d.get("events") or []
print(hashlib.sha256(json.dumps(rows, sort_keys=True).encode()).hexdigest()[:16], len(rows))
'
}

read_all() { # $1 = host, $2 = cb -> "name value value" lines
  local host=$1 cb=$2
  for r in $ROUTES; do printf 'route %s %s\n' "$r" "$(page_text_hash "$host$r" "$cb")"; done
  for f in $FEEDS; do printf 'feed %s %s\n' "$f" "$(feed_hash "$host/$f/index.json" "$cb")"; done
  for f in $FILES; do printf 'file %s %s\n' "$f" "$(file_hash "$host/$f" "$cb")"; done
}

# A COMPARISON BETWEEN TWO EMPTY BODIES IS NOT AN AGREEMENT. main's ruling, 21 December 2026. Proved by
# pointing both hosts at a dead address: the routes and feeds tables agreed, because both hosts returned
# nothing and nothing equals nothing, and the only thing that caught it was the single TREE_FILES
# default. Every compared URL is now read for its status and its length first. A host that does not
# answer 200 with a body is UNREADABLE, the gate says so, and it exits 2 - could not compare - rather
# than 1, because "the two hosts differ" and "I could not see one of them" send a reader to different
# places. The probe is inside the retry loop: pages.dev legitimately serves an older build for a few
# minutes after a push, and a 404 during that window is a slow publish, not a broken host.
probe() { # $1 = url -> "status bytes"
  curl -sL -m 30 -o /dev/null -w '%{http_code} %{size_download}' "$1?cb=$(date +%s)" 2>/dev/null || echo "000 0"
}

probe_all() { # -> "url status bytes" lines for every compared URL on both hosts
  local host r f st by
  for host in "$REF" "$CF"; do
    for r in $ROUTES; do
      read -r st by <<<"$(probe "$host$r")"
      printf '%s %s %s\n' "$host$r" "${st:-000}" "${by:-0}"
    done
    for f in $FEEDS; do
      read -r st by <<<"$(probe "$host/$f/index.json")"
      printf '%s %s %s\n' "$host/$f/index.json" "${st:-000}" "${by:-0}"
    done
    for f in $FILES; do
      read -r st by <<<"$(probe "$host/$f")"
      printf '%s %s %s\n' "$host/$f" "${st:-000}" "${by:-0}"
    done
  done
}

REF_TABLE=$(read_all "$REF" "$(date +%s)")
waited=0
unreadable=""
for i in $(seq 1 "$ATTEMPTS"); do
  CF_TABLE=$(read_all "$CF" "$(date +%s)")
  unreadable=$(probe_all | awk '$2 != 200 || $3 == 0 { print "  " $1 " answered " $2 " with " $3 " bytes" }')
  bad=$(diff <(printf '%s\n' "$REF_TABLE") <(printf '%s\n' "$CF_TABLE") | grep '^[<>]' || true)
  # A file the publish only carries must reach the edge unchanged. Two hosts can agree and both be
  # wrong: on 11 Dec a second writer replaced the collector's 21-row feed with a stale 9-row copy and
  # every route stayed green. This compares what main carries with what the reference host serves.
  for path in $TREE_FILES; do
    want=$(git -C /downloads/ng-final show "HEAD:$path" 2>/dev/null | sha256sum | cut -c1-16)
    [ -n "$want" ] || continue
    got=$(curl -sL -m 30 "$REF/$path?cb=$(date +%s)" | sha256sum | cut -c1-16)
    [ "$want" = "$got" ] || bad="$bad
  tree $path: published $want, served $got"
  done
  if [ -z "$bad" ] && [ -z "$unreadable" ]; then
    echo "hosts agree: $(printf '%s\n' "$REF_TABLE" | wc -l | tr -d ' ') comparison(s), pages.dev caught up after ${waited}s"
    exit 0
  fi
  if [ "$i" -lt "$ATTEMPTS" ]; then sleep "$SLEEP"; waited=$((waited + SLEEP)); fi
done
if [ -n "$unreadable" ]; then
  echo "COULD NOT COMPARE after ${waited}s of waiting (${ATTEMPTS} reads): a host did not answer 200 with a body," >&2
  echo "so there is nothing to compare. Two hosts that both return nothing agree perfectly and prove nothing." >&2
  printf '%s\n' "$unreadable" >&2
  echo "  exit 2: the gate could not answer. Re-run when both hosts answer, or read the host named above." >&2
  exit 2
fi
echo "HOSTS DISAGREE after ${waited}s of waiting (${ATTEMPTS} reads):" >&2
printf '%s\n' "$bad" | sed 's/^</  github.io:/; s/^>/  pages.dev:/' >&2
echo "  each line is <what> <name> <content-hash> <characters-or-rows>" >&2
echo "  if pages.dev is still serving an older build, the publish is slow rather than wrong; if it never catches up, cf-root's build is failing - check Cloudflare, not the source" >&2
exit 1
