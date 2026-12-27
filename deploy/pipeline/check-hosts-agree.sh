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

# WHICH BUILD IS EACH HOST ON (main, 23 December 2026). The bytes can differ for two reasons that need
# different answers: a host is still building the commit that was just pushed (pending - wait, then it
# matches), or it is already on that commit and still serves different bytes (a disagreement - stop and
# look). Collapsing both into "HOSTS DISAGREE" cannot be acted on: on 23 December github.io was a whole
# build behind, so /forms/ differed on the stylesheet asset name alone, and the message read like a
# content fault. Both hosts publish their build-id.json; the source sha it names is the common key, and
# pages.dev also names the cf-root build_commit. So the gate reads those, and a host that is not yet on
# the source being published is PENDING, not a disagreement.
EXPECT_SOURCE=${EXPECT_SOURCE:-}
if [ -z "$EXPECT_SOURCE" ]; then
  for f in /downloads/ng-final/deploy-source.json /downloads/root-tree/dist/deploy-source.json \
           /downloads/root-tree/public/deploy-source.json /downloads/root-tree/deploy-source.json; do
    [ -f "$f" ] || continue
    # the marker names the commit under "source"; build-id.json names it under "source_sha". Read both,
    # because reading only the wrong key made the gate say "source unknown" and fall back to the
    # disagreement branch on a publish that was only waiting for Cloudflare (23 December, /forms/).
    EXPECT_SOURCE=$(python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(d.get("source") or d.get("source_sha") or "")' "$f" 2>/dev/null)
    [ -n "$EXPECT_SOURCE" ] && break
  done
fi

host_build() { # host -> "<source_sha> <build_commit>"
  curl -sL -m 20 "$1/build-id.json?cb=$(date +%s)" 2>/dev/null | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    print("unreadable unreadable"); raise SystemExit
print(d.get("source_sha") or "unnamed", d.get("build_commit") or "unnamed")
'
}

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
        read -r REF_SHA REF_COMMIT <<<"$(host_build "$REF")"
        read -r CF_SHA CF_COMMIT <<<"$(host_build "$CF")"
        # THE QUESTION THIS GATE EXISTS TO ANSWER IS NOT "DO THE TWO HOSTS LOOK ALIKE" (24 December 2026).
        # Content tables matched on a publish that changed no reader-visible content while pages.dev was
        # still serving the previous build, and the line printed "hosts agree" - true, about the wrong
        # subject. The build ids were already being fetched here and were used only to explain a failure.
        # So the pass now requires the identity as well as the content, and the line carries the evidence
        # it was decided on: which source each host says it is serving, and which commit each built.
        if [ -z "$EXPECT_SOURCE" ]; then
          echo "content agrees, BUILD IDENTITY UNKNOWN: nothing named the source this publish carries, so this is not a pass." >&2
          echo "  github.io build-id: source ${REF_SHA} build_commit ${REF_COMMIT}" >&2
          echo "  pages.dev build-id: source ${CF_SHA} build_commit ${CF_COMMIT}" >&2
          exit 2
        fi
        if [ "$REF_SHA" = "$EXPECT_SOURCE" ] && [ "$CF_SHA" = "$EXPECT_SOURCE" ]; then
          # EVERY PAGE, NOT FIVE (26 December 2026). The comparisons above sample five routes plus the
          # feeds and three named files, which misses the page nobody would catch: one whose
          # reader-visible text differs while the feeds and named files match. A board measured "0 of
          # 258 pages byte-identical" and was right about the bytes and wrong about the site - two hosts
          # building one source never match byte for byte, because each build hashes its own chunk names
          # into the markup, and the text always can. This reads all 258 from the sitemap. It refuses
          # when a page does not answer on both hosts: a page that could not be fetched is not a page
          # that agrees.
          # A CHECK THAT COULD NOT LOOK MUST NOT READ AS A FAULT (27 December 2026). This used to collapse
          # every non-zero from the text sweep into exit 1, so the publisher printed "the two hosts do not
          # serve the same site" over a single transient 503 from github.io. The sweep already tells the
          # two apart - 1 means it read both and they differ, 2 means it could not read a page at all -
          # so the codes are carried through here: 4 is "could not compare", 1 is a disagreement.
          if [ "${TEXT_SWEEP:-1}" = "1" ]; then
            node /downloads/nightly/check-hosts-text.mjs --ref "$REF" --cf "$CF"
            TEXT_RC=$?
            if [ "$TEXT_RC" -eq 2 ]; then
              echo "CANNOT COMPARE (text sweep): a page did not answer on both hosts after a retry, so the sweep proved nothing either way. The sampled routes above did agree, and this is the CHECK failing to see rather than the hosts disagreeing." >&2
              exit 4
            fi
            if [ "$TEXT_RC" -ne 0 ]; then
              echo "STOPPED: the two hosts read differently on at least one page. This is the comparison the sampled routes cannot make." >&2
              exit 1
            fi
          fi
          echo "hosts agree: both serve source ${EXPECT_SOURCE} (github.io build_commit ${REF_COMMIT}, pages.dev build_commit ${CF_COMMIT}); $(printf '%s\n' "$REF_TABLE" | wc -l | tr -d ' ') comparison(s) matched; pages.dev caught up after ${waited}s"
          exit 0
        fi
        # Otherwise a host has not caught up yet: fall through to the sleep and read again inside the bound.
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
read -r REF_SHA REF_COMMIT <<<"$(host_build "$REF")"
read -r CF_SHA CF_COMMIT <<<"$(host_build "$CF")"
pending=""
if [ -n "$EXPECT_SOURCE" ]; then
  [ "$REF_SHA" = "$EXPECT_SOURCE" ] || pending="$pending
  github.io is still on source ${REF_SHA}, waiting for ${EXPECT_SOURCE}"
  [ "$CF_SHA" = "$EXPECT_SOURCE" ] || pending="$pending
  pages.dev is still on source ${CF_SHA}, waiting for ${EXPECT_SOURCE}"
fi
if [ -n "$pending" ]; then
  echo "PENDING after ${waited}s of waiting (${ATTEMPTS} reads): a host has not finished building the source this publish names (${EXPECT_SOURCE})." >&2
  printf '%s\n' "$pending" >&2
  echo "  github.io build-id: source ${REF_SHA} build_commit ${REF_COMMIT}" >&2
  echo "  pages.dev build-id: source ${CF_SHA} build_commit ${CF_COMMIT}" >&2
  echo "  this is not a content disagreement: nothing here says the site is wrong, only that a host has not caught up inside the bound." >&2
  exit 3
fi
echo "HOSTS DISAGREE after ${waited}s of waiting (${ATTEMPTS} reads):" >&2
printf '%s\n' "$bad" | sed 's/^</  github.io:/; s/^>/  pages.dev:/' >&2
echo "  each line is <what> <name> <content-hash> <characters-or-rows>" >&2
echo "  both hosts report source ${EXPECT_SOURCE:-unknown} (github.io build_commit ${REF_COMMIT}, pages.dev build_commit ${CF_COMMIT}), so this is a content difference on the same source, not a build still running." >&2
exit 1
