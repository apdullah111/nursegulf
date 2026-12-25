#!/bin/bash
# ledger-publish-rows.sh - the FIRST of the ledger's two moments.
#
# The ledger has one row per host per moment. At the publish moment this writes the half that the
# publish itself knows: which source, which cf-root commit, which build, and the clock. The served
# half - what each host actually answered, hashed - is written later by the lane's own reading, from
# a reading it took, never from anything this script guesses.
#
# Usage: ledger-publish-rows.sh <source-sha> <cf-root-sha> <dist-dir> <tree-dir> <out-file>
#
# It appends and never rewrites, and it is deliberately non-fatal to the publish: a record that can
# stop a deploy is a worse record than a missing row, because the missing row is visible in the
# difference between publishes and a stopped deploy is not.
set -u
SRC=${1:-}; CF=${2:-}; DIST=${3:-}; TREE=${4:-}; OUT=${5:-}
[ -n "$SRC" ] && [ -n "$CF" ] && [ -n "$DIST" ] && [ -n "$OUT" ] || {
  echo "ledger-publish-rows: usage: <source> <cf-root> <dist> <tree> <out>" >&2; exit 2; }
BI="$DIST/build-id.json"
[ -f "$BI" ] || { echo "ledger-publish-rows: no build-id at $BI, nothing written" >&2; exit 3; }

AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
ENTRY=$(jq -r '.entry_name // ""' "$BI" | sed 's#.*/##')
ENTRY_SHA=$(jq -r '.entry_sha256 // ""' "$BI")
BUILT_AT=$(jq -r '.built_at // ""' "$BI")
BEFORE=""
[ -f "$DIST/deploy-source.json" ] && BEFORE=$(jq -r '.cf_root_before // ""' "$DIST/deploy-source.json" 2>/dev/null)
SUBJECT=$(git -C "$TREE" log -1 --format=%s "$SRC" 2>/dev/null | cut -c1-120)
CF_AT=$(git -C "$TREE" log -1 --format=%cI "$CF" 2>/dev/null)
ITEMS=""; CASES=""
if [ -n "$TREE" ] && [ -f "$TREE/bank/index.json" ]; then
  ITEMS=$(jq -r '(.totals.gulf // 0) + (.totals.nclex // 0)' "$TREE/bank/index.json" 2>/dev/null)
  CASES=$(jq -r '(.totals.gulf_cases // 0) + (.totals.nclex_cases // 0)' "$TREE/bank/index.json" 2>/dev/null)
fi

# What each host's row may carry at this moment differs, and the difference is a fact about the two
# builds rather than an omission. github.io serves the root of main, which is the dist this publish
# stamps, so its entry and built_at are known here and are the ones it will serve. pages.dev serves a
# bundle Cloudflare builds from cf-root after this push; its entry does not exist yet and its built_at
# is Cloudflare's, not this dist's. Writing the dist's values into the pages.dev row would be the
# class of error this ledger exists to catch, so that row carries the publish facts only and the
# served reading fills the rest.
for HOST in https://nursegulf.pages.dev https://apdullah111.github.io/nursegulf; do
  if [ "$HOST" = "https://apdullah111.github.io/nursegulf" ]; then R_ENTRY=$ENTRY; R_SHA=$ENTRY_SHA; R_AT=$BUILT_AT
  else R_ENTRY=""; R_SHA=""; R_AT=""; fi
  jq -cn --arg at "$AT" --arg built_at "$R_AT" --arg cases "$CASES" --arg before "$BEFORE" \
        --arg cf "$CF" --arg cf_at "$CF_AT" --arg entry "$R_ENTRY" --arg entry_sha "$R_SHA" \
        --arg host "$HOST" --arg items "$ITEMS" --arg source "$SRC" --arg subject "$SUBJECT" \
        --arg written "$AT" \
    '{at:$at, built_at:(if $built_at=="" then null else $built_at end), cases:($cases|tonumber?), cf_root_before:(if $before=="" then null else $before end),
      cf_root_tip:$cf, cf_root_tip_at:$cf_at,
      entry:(if $entry=="" then null else $entry end), entry_sha:(if $entry_sha=="" then null else $entry_sha end), host:$host,
      items:($items|tonumber?), source:$source, source_subject:(if $subject=="" then null else $subject end),
      written_at:$written}' >> "$OUT" || exit 4
done
echo "ledger-publish-rows: wrote 2 publish rows for source ${SRC:0:9} cf-root ${CF:0:9} to $OUT"
