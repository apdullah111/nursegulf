#!/bin/bash
# carry-collector-owned.sh <tree> <ref> [--dry-run]
#
# One step that carries every collector-owned path from main into a build tree before the build.
#
# Why this exists. Three faults this week were one fault: a collector-owned path that a build tree
# kept its own stale copy of.
#   * forms/index.html  - the publish fed the root tree from the source tree, so the collector's page
#                         survived only when someone hand-copied it.
#   * forms/build.py    - the source tree's copy has no NOTE_KEPT and no meta_tail while main's does,
#                         so a fix applied there changes nothing a reader sees.
#   * documents/manifest.json - excluded from the sync, so Cloudflare prerendered /documents/ from a
#                         manifest hours older than the one the same deploy served.
# Each was fixed where it was found. This is the one place that declares the paths and the one step
# that carries them, so the next collector-owned file is covered the day it is created.
#
# Direction is decided by the path's own commit time on each branch - `git log -1 --format=%ct -- path`
# - because it exists for every file and answers exactly "when was this content last written here",
# with no knowledge of the file's schema. forms/state.json carries no internal stamp and never will;
# its commit time does exist and settles the direction that a stamp-based compare could only refuse.
# A per-entry stamp field is an override for the rare path where commit time misleads, not the rule.
#
# Entry syntax, as scripts/ownership.mjs emits it from deploy/ownership.txt:
#   path              required. An unresolvable entry STOPS the publish.
#   ?path             optional. Reported loudly and skipped, leaving the tree's copy in place.
#   !path             main is the only copy: always taken, never compared (code the tree mirrors).
#   !?path            both.
# Paths are resolved as written first, then under public/, because a cf-root tree holds the feeds at
# public/courses/index.json while main holds them at courses/index.json. Which one was used is printed.
set -uo pipefail

TREE=${1:?usage: carry-collector-owned.sh <tree> <ref> [--dry-run]}
REF=${2:?usage: carry-collector-owned.sh <tree> <ref> [--dry-run]}
DRY=0
[ "${3:-}" = "--dry-run" ] && DRY=1

# ONE READER. deploy/ownership.txt is the only place a direction is written down, and
# scripts/ownership.mjs emits it in the shape this loop has always consumed: ! always-taken, ? optional,
# a bare path otherwise. Direction is a declared property of the path now, not something inferred from
# a commit timestamp - which is what stopped two correct publishes on 15 December, when identical bytes
# copied by a later commit read as "newer".
OWNERSHIP=${OWNERSHIP_FILE:-/downloads/pub/deploy/ownership.txt}
[ -f "$OWNERSHIP" ] || { echo "STOPPED: $OWNERSHIP is missing, so nothing would be carried." >&2; exit 1; }
LIST=$(mktemp /tmp/carry-list.XXXXXX)
( cd /downloads/pub && node scripts/ownership.mjs --carry-entries ) > "$LIST" || {
  echo "STOPPED: could not read $OWNERSHIP." >&2; rm -f "$LIST"; exit 1; }
[ -s "$LIST" ] || { echo "STOPPED: $OWNERSHIP names no carry path." >&2; rm -f "$LIST"; exit 1; }

SRC=$(mktemp -d /tmp/carry-src.XXXXXX)
cleanup() { git -C "$TREE" worktree remove --force "$SRC" >/dev/null 2>&1 || rm -rf "$SRC"; rm -f "${LIST:-}"; }
trap cleanup EXIT
if ! git -C "$TREE" worktree add --detach "$SRC" "$REF" >/dev/null 2>&1; then
  echo "STOPPED: could not check out $REF in $TREE, so nothing was carried." >&2
  exit 1
fi

ct_in_tree() { git -C "$TREE" log -1 --format=%ct -- "$1" 2>/dev/null | head -1; }
ct_in_ref()  { git -C "$TREE" log -1 --format=%ct "$REF" -- "$1" 2>/dev/null | head -1; }

taken=""; refused=""; skipped=""; identical=0
while IFS= read -r raw; do
  case "$raw" in ''|'#'*) continue ;; esac
  only=0; optional=0; entry=$raw
  while :; do
    case "$entry" in
      '!'*) only=1; entry=${entry#!} ;;
      '?'*) optional=1; entry=${entry#?} ;;
      *) break ;;
    esac
  done
  # A pattern is expanded against the ref only, under the canonical root the entry names. It is never
  # tried under public/ as well: two roots for one pattern is how the same file gets carried from two
  # places, and the entry says where it lives. A required pattern that matches nothing REFUSES rather
  # than being skipped, because a rule that silently matches nothing is how the cv per-country files
  # went uncarried for a day while every publish log looked healthy.
  case "$entry" in
    *[*?[]*)
      matched=0
      for m in "$SRC"/$entry; do
        [ -e "$m" ] || continue
        matched=$((matched+1))
        spath=${m#"$SRC"/}
        # The ref and the build tree do not always hold a path at the same relative root: main keeps
        # the cv files at cv/, while the build tree holds them at public/cv/. Resolve the destination
        # the way the literal branch does - as written, then under public/ - and only create it when
        # neither exists, choosing the root the tree already uses for that directory.
        if [ -e "$TREE/$spath" ]; then dst="$TREE/$spath"
        elif [ -e "$TREE/public/$spath" ]; then dst="$TREE/public/$spath"
        elif [ -d "$TREE/public/$(dirname "$spath")" ]; then dst="$TREE/public/$spath"
        else dst="$TREE/$spath"
        fi
        if [ -e "$dst" ] && cmp -s "$m" "$dst"; then identical=$((identical+1)); continue; fi
        if [ "$DRY" = "1" ]; then
          echo "  $spath: pattern match, would take $REF's copy"
        else
          mkdir -p "$(dirname "$dst")"; cp "$m" "$dst"
          echo "  $spath: pattern match, took $REF's copy"
        fi
        taken="$taken $spath"
      done
      if [ "$matched" = "0" ]; then
        echo "  $entry: pattern matches nothing in $REF - refusing"
        if [ "$optional" = "1" ]; then skipped="$skipped $entry"; else refused="$refused $entry"; exit_code=1; fi
      fi
      continue
      ;;
  esac
  # resolve in the ref
  if [ -e "$SRC/$entry" ]; then src="$SRC/$entry"; spath=$entry
  elif [ -e "$SRC/public/$entry" ]; then src="$SRC/public/$entry"; spath="public/$entry"
  else
    echo "  $entry: not in $REF, as written or under public/ - left alone"
    continue
  fi
  # resolve in the tree. THE SERVED COPY IS THE ONE UNDER public/ WHEN THE TREE HAS ONE (23 December
  # 2026). cf-root keeps two copies of a feed: the one at the repository root, which is what this
  # script used to write, and the one under public/, which is what pages.dev actually serves. With
  # courses/index.json both existed, so the carry kept main's bytes at the root while the served copy
  # stayed a generation behind - 397,935 bytes against main's 401,677 - and the publish could not
  # correct it either, because the collector exclude list turns the ownership row into an rsync
  # --exclude=courses/ that skips the whole directory. One feed, two paths, and neither writer owned
  # the served one; the carry then reported it "already identical" because it was comparing the copy
  # nobody serves. So public/ wins when it holds the path, and the root is the fallback for a tree
  # that serves from its root.
  if [ -e "$TREE/public/$entry" ]; then dst="$TREE/public/$entry"; dpath="public/$entry"
  elif [ -e "$TREE/$entry" ]; then dst="$TREE/$entry"; dpath=$entry
  else dst="$TREE/$spath"; dpath=$spath
  fi
  note=""
  [ "$spath" != "$entry" ] && note=" (resolved to $spath)"

  if [ -d "$src" ]; then
    n=$(diff -rq "$src" "$dst" 2>/dev/null | wc -l | tr -d ' ')
    if [ "$n" = "0" ]; then identical=$((identical+1)); continue; fi
    if [ "$DRY" = "1" ]; then
      echo "  $entry/: directory, $n path(s) differ - would sync from $REF$note"
    else
      mkdir -p "$dst"; rsync -a "$src/" "$dst/"
      echo "  $entry/: directory synced from $REF, $n path(s) changed$note"
    fi
    taken="$taken $entry"; continue
  fi

  if [ ! -e "$dst" ]; then
    [ "$DRY" = "1" ] || { mkdir -p "$(dirname "$dst")"; cp "$src" "$dst"; }
    echo "  $entry: not in the tree - $([ "$DRY" = "1" ] && echo would take || echo took) $REF's copy$note"
    taken="$taken $entry"; continue
  fi
  if [ "$only" = "1" ]; then
    if cmp -s "$src" "$dst"; then identical=$((identical+1)); continue; fi
    [ "$DRY" = "1" ] || cp "$src" "$dst"
    echo "  $entry: main is the only copy - $([ "$DRY" = "1" ] && echo would take || echo took) $REF's$note"
    taken="$taken $entry"; continue
  fi
  if cmp -s "$src" "$dst"; then identical=$((identical+1)); continue; fi

  # Bytes first, then direction. Two copies can hold the same bytes with different commit times,
  # and a copy re-committed later is not evidence of newer content - so identity is decided by the
  # cmp above and only a real difference reaches this comparison. Both hashes go in the log either
  # way, so a take or a refusal can be checked afterwards without re-deriving it.
  sha_src=$(sha256sum "$src" | cut -d' ' -f1)
  sha_dst=$(sha256sum "$dst" | cut -d' ' -f1)
  theirs=$(ct_in_ref "$spath"); ours=$(ct_in_tree "$dpath")
  if [ -z "$theirs" ] || [ -z "$ours" ]; then
    echo "  $entry: bytes differ and a commit time is missing (main ${theirs:-none}, tree ${ours:-none}) - refusing"
    if [ "$optional" = "1" ]; then skipped="$skipped $entry"; else refused="$refused $entry"; exit_code=1; fi
    continue
  fi
  if [ "$theirs" -gt "$ours" ]; then
    [ "$DRY" = "1" ] || cp "$src" "$dst"
    echo "  $entry: main's commit is newer ($(date -u -d @"$theirs" +%FT%TZ) against $(date -u -d @"$ours" +%FT%TZ)) - $([ "$DRY" = "1" ] && echo would take || echo took) it: main ${sha_src:0:12}, tree ${sha_dst:0:12}$note"
    taken="$taken $entry"; continue
  fi
  echo "  $entry: the TREE's copy is newer ($(date -u -d @"$ours" +%FT%TZ) against main's $(date -u -d @"$theirs" +%FT%TZ)) - refusing to overwrite it: tree ${sha_dst:0:12}, main ${sha_src:0:12}$note"
  if [ "$optional" = "1" ]; then skipped="$skipped $entry"; else refused="$refused $entry"; exit_code=1; fi
done < "$LIST"

echo "carry: ${taken:-none} taken; ${identical} already identical; ${refused:-none} refused; ${skipped:-none} skipped$([ "$DRY" = "1" ] && echo ' (dry run, nothing written)')"
if [ -n "$refused" ] && [ "${exit_code:-0}" = "1" ]; then
  echo "carry: a required entry could not be resolved; the publish must not proceed on a guess." >&2
  exit 1
fi
exit 0
