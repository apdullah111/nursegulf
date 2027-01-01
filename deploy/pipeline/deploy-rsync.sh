#!/bin/bash
# rsync a dist into the deploy tree, refusing to touch any path the jobs bot owns.
# usage: deploy-rsync.sh <dist-dir> <tree-dir>
set -uo pipefail
DIST=${1:?dist dir}; TREE=${2:?tree dir}
PATTERNS=/downloads/nightly/deploy-excludes.txt
args=()
while IFS= read -r p; do
  case "$p" in ''|'#'*) continue;; esac
  args+=("--exclude=$p")
done < "$PATTERNS"
cd "$TREE" || exit 1
REQUIRED="jobs/index.json jobs/manifest.json scholarships/index.json events/index.json"
# A deploy that publishes a site without a feed, or with a different one than the bot left,
# is a silent downgrade of the most valuable page on the site. Stop instead.
for f in $REQUIRED; do
  if [ ! -s "$f" ]; then
    echo "REFUSED: $f is missing or empty in $TREE. The bot's feed is not there to publish." >&2
    exit 4
  fi
done
# events/index.json is publish-owned since 11 Dec, so it is present in REQUIRED but not in this
# fingerprint: a feed the publish is allowed to update must not trip the "a bot-owned feed changed"
# refusal. The other three are still collector-owned and still must not move.
BOT_FEEDS="jobs/index.json jobs/manifest.json scholarships/index.json"
feed_fingerprint() {
  for f in $BOT_FEEDS; do sha256sum "$f"; done
}
before=$(feed_fingerprint)
hash_feeds() {
  for f in jobs/index.json jobs/manifest.json jobs/countries/AE.json scholarships/index.json events/index.json; do
    [ -f "$f" ] && printf '  %s %s\n' "$f" "$(sha256sum "$f" | cut -c1-16)"
  done
  [ -f diplomas/index.json ] && echo "  diplomas/index.json PRESENT (should not exist)" || echo "  diplomas/index.json absent"
}
echo "== bot-owned files before"
hash_feeds
dry=$(rsync -an --itemize-changes "${args[@]}" "$DIST/" ./ 2>&1)
bad=$(printf '%s\n' "$dry" | grep -E 'jobs/(index|manifest|benchmarks|egypt)\.json|jobs/(countries|desc|demonstrator)/|jobs/[^/]*\.(py|md)|(scholarships|diplomas)/index\.json' || true)
if [ -n "$bad" ]; then
  echo "REFUSED: the dry run would write bot-owned paths:"
  printf '%s\n' "$bad" | head -20
  exit 2
fi
echo "== dry run clean, $(printf '%s\n' "$dry" | grep -c '^[<>ch]') change entries"
rsync -a "${args[@]}" "$DIST/" ./ || exit 1
echo "== bot-owned files after"
hash_feeds
after=$(feed_fingerprint)
if [ "$before" != "$after" ]; then
  echo "REFUSED: a bot-owned feed changed during the deploy." >&2
  diff <(printf '%s\n' "$before") <(printf '%s\n' "$after") >&2 || true
  exit 3
fi
echo "== feed fingerprints unchanged ($(printf '%s\n' "$before" | wc -l) files)"

# Hashed names are what a page references, and the HTML ships with max-age=600. So the tree keeps
# the build just produced AND the one before it: a visitor holding ten-minute-old HTML still finds
# the chunk it names, and a tab open across a publish keeps working. Older than one cycle is an
# orphan. State lives outside the repo so no deploy noise lands in it.
python3 /downloads/nightly/assets-union.py "$1" "$2" || exit 5

# Pages the build no longer produces are orphans, and the audit below (rightly) refuses a served
# page that names a chunk the prune has dropped. So reconcile first: delete a page the build does
# not produce and NAME it in the log, because a silent deletion is what the never-delete rule was
# protecting against, while a named one is just a withdrawal made visible. A reconcile that cannot
# judge - missing dirs, or a build with no interview pages at all - refuses rather than guessing.
python3 /downloads/nightly/reconcile-orphans.py "$2" "$1" --build-ok /downloads/.build-ok-pub --log /downloads/nightly/reconcile.log
rc=$?
if [ "$rc" -ne 0 ]; then
  echo "REFUSED: the served tree could not be reconciled with the build (reconcile exit $rc)." >&2
  exit 6
fi


# The served tree is the third state in our own standard and it had no check until today. Hard
# failures stop the deploy here, before anything is pushed: a warning on a served-tree check is a
# check nobody reads.
if [ -f /downloads/block/scripts/audit-served.mjs ]; then
  if ! node /downloads/block/scripts/audit-served.mjs --dir "$2" \
       --assets-state /downloads/nightly/state/assets-prev.json \
       --assets-pending /downloads/nightly/state/assets-pending.json; then
    echo "REFUSED: the served tree failed its audit." >&2
    exit 4
  fi
else
  echo "REFUSED: scripts/audit-served.mjs is missing; the served tree cannot be verified." >&2
  exit 4
fi
