#!/bin/bash
# Make one tree's public/cv/ describe itself before it is carried (owner, 2026-12-20).
#
# Two failures this closes, both seen on cf-root:
#   * cv/rebuild.py prunes a country's req file when no posting is behind it, and cv/sets.json is only
#     the directory listing of the req files. The carry copied sets.json from the feed checkout
#     instead of deriving it from the tree it was publishing, so a mirror could hold one set of files
#     beside another generation's index - cf-root said AE records_with_items 0 while its own
#     req-AE.json carried 106.
#   * a req file pruned on main survived on cf-root because nothing compared the two trees. req-LB.json
#     lived there until it was deleted by hand (46ce99e92), and without a rule it comes back the next
#     time a country's postings drop to zero.
#   * and the feed checkout is not a safe reference either: on 2026-12-20 it still held req-LB.json and
#     a sets.json stamped 14 December while main had pruned Lebanon. The old carry copied both, so it
#     re-published the very files it should have removed.
#
# So the reference is main's cv/ directory, in both directions: every req file main carries is written
# into the tree, every req file main no longer carries is deleted from it, and the index is then
# generated from the files that are actually there by scripts/cv/index-requirement-sets.mjs - the
# generator, never a hand-written list.
#
# usage: cv-carry-sync.sh <tree-root> <label> [--dry]
#   <tree-root>  a checkout whose public/cv/ is about to be published (worktree of source or cf-root)
#   <label>      what to call it in the log ("cf-root", "source")
#   --dry        do everything except write; prints what would change
# exit 0 = the tree is coherent, 1 = it is not and must not be published.
#
# Prints, always, both counts: "added N", "pruned N" and "regenerated sets.json with M set(s)".
# A zero and a rule that did not run must never read the same.
set -uo pipefail
REPO=${REPO:-/tmp/ng/repo}
ROOT=${1:?usage: cv-carry-sync.sh <tree-root> <label> [--dry]}
LABEL=${2:-tree}
DRY=0
[ "${3:-}" = "--dry" ] && DRY=1
CV="$ROOT/public/cv"

[ -d "$CV" ] || { echo "FAIL cv($LABEL): no $CV"; exit 1; }

git -C "$REPO" fetch -q origin main || { echo "FAIL cv($LABEL): could not fetch origin/main"; exit 1; }
main_files=$(git -C "$REPO" ls-tree --name-only origin/main:cv/ | grep -E '^req-[A-Z]{2}\.json$' || true)
[ -n "$main_files" ] || { echo "FAIL cv($LABEL): main carries no req-*.json"; exit 1; }
# One space-separated set, so a membership test cannot be fooled by newlines.
main_set=" $(echo $main_files | tr '\n' ' ') "

# What main carries, the tree must carry - the same bytes, so the mirror cannot hold a country's set
# from an older generation.
added=0
for f in $main_files; do
  if [ -f "$CV/$f" ] && git -C "$REPO" show "origin/main:cv/$f" | cmp -s - "$CV/$f"; then continue; fi
  if [ "$DRY" = "1" ]; then
    echo "cv($LABEL): would write $f from main"
  else
    git -C "$REPO" show "origin/main:cv/$f" > "$CV/$f" || { echo "FAIL cv($LABEL): could not read main's $f"; exit 1; }
    echo "cv($LABEL): wrote $f from main"
  fi
  added=$((added + 1))
done
echo "cv($LABEL): wrote $added req file(s) from main"

# What main no longer carries, the tree must not carry.
pruned=0
for f in "$CV"/req-*.json; do
  [ -e "$f" ] || continue
  b=$(basename "$f")
  case "$main_set" in
    *" $b "*) continue ;;
  esac
  if [ "$DRY" = "1" ]; then
    echo "cv($LABEL): would prune $b (main no longer carries it)"
  else
    git -C "$ROOT" rm -q --cached "public/cv/$b" 2>/dev/null || true
    rm -f "$f"
    echo "cv($LABEL): pruned $b (main no longer carries it)"
  fi
  pruned=$((pruned + 1))
done
echo "cv($LABEL): pruned $pruned req file(s)"

# The index comes from the files in this tree, by the generator the site uses.
GEN="$ROOT/scripts/cv/index-requirement-sets.mjs"
if [ ! -f "$GEN" ]; then
  GEN=/tmp/cv-index-requirement-sets.mjs
  git -C "$REPO" show origin/cf-root:scripts/cv/index-requirement-sets.mjs > "$GEN" 2>/dev/null \
    || { echo "FAIL cv($LABEL): no sets generator in the tree and none on cf-root"; exit 1; }
  echo "cv($LABEL): using the cf-root copy of the generator (this tree has none)"
fi
command -v node >/dev/null 2>&1 || { echo "FAIL cv($LABEL): node is not available, so sets.json cannot be regenerated"; exit 1; }

if [ "$DRY" = "1" ]; then
  out=$(node "$GEN" --dir "$CV" --dry 2>&1) || { echo "FAIL cv($LABEL): generator refused the tree: $out"; exit 1; }
  echo "cv($LABEL): would regenerate sets.json ($out)"
  exit 0
fi

out=$(node "$GEN" --dir "$CV" 2>&1) || { echo "FAIL cv($LABEL): generator refused the tree: $out"; exit 1; }
n=$(python3 -c "import json,sys;print(len(json.load(open(sys.argv[1])).get('sets',[])))" "$CV/sets.json") \
  || { echo "FAIL cv($LABEL): sets.json unreadable after generation"; exit 1; }
echo "cv($LABEL): regenerated sets.json with $n set(s) - $out"
exit 0
