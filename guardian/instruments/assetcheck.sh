#!/bin/sh
# assetcheck.sh - is every bundle and asset the site needs actually being served?
#
# WHY THIS EXISTS: an entry bundle that 404s, or a retained entry whose named asset 404s, is a blank
# page for anyone holding a cached copy of the HTML. That failure is silent from the outside: the
# home page looks fine and only the cached visitor sees it.
#
# WHAT IT PROVES, three things:
#   1. the entry the served HTML names answers 200, and every asset that entry names answers 200;
#   2. each of the retained entry bundles (default 8, the retention rule) answers 200;
#   3. every asset each retained entry names answers 200.
#
# WHICH TREE. Parts 2 and 3 are about the build output committed to a branch, so they are measured on
# the host that serves that branch: origin/main is a built tree and github.io serves it. pages.dev is
# built by Cloudflare from cf-root, which is source, so its built entry names exist only after a
# build and cannot be listed from a tree - part 1 covers the served entry there, parts 2 and 3 do
# not apply. Defaults: HOST=pages.dev for part 1, RETHOST=github.io with BRANCH=main for parts 2-3.
#
# DOES NOT COVER: whether a page renders, what it says, console errors, or runtime data files a page
# fetches after load (the five feed directories are feedage.py's job). A pass here means the bytes
# are there, nothing more. When parts 2-3 cannot run, this exits 3 (INCOMPLETE) rather than passing:
# a missing check must never read like a clean one.
#
# USAGE: sh assetcheck.sh [host] [retained-count]
#   BRANCH=main RETHOST=https://apdullah111.github.io/nursegulf CLONE=/tmp/ngrepo

HOST=${1:-https://nursegulf.pages.dev}
KEEP=${2:-8}
CLONE=${CLONE:-}
if [ -z "$CLONE" ]; then
  for c in /tmp/ngrepo /tmp/guardian; do
    if [ -d "$c/.git" ]; then CLONE=$c; break; fi
  done
fi
CLONE=${CLONE:-/tmp/ngrepo}
BRANCH=${BRANCH:-main}
RETHOST=${RETHOST:-https://apdullah111.github.io/nursegulf}
TS=$(date +%s)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
: > "$TMP/served_assets.txt"; : > "$TMP/retained.txt"; : > "$TMP/retained_assets.txt"

# ---- 1. the served entry on the host asked for
curl -s --max-time 40 "$HOST/?cb=$TS" -o "$TMP/index.html"
entry=$(grep -oE 'assets/index-[A-Za-z0-9_-]+[.]js' "$TMP/index.html" | head -1)
if [ -z "$entry" ]; then
  echo "FATAL: the served HTML names no entry bundle ($HOST)"
  exit 2
fi
echo "host $HOST  served entry $entry  read $(date '+%Y-%m-%d %H:%M %Z')"
curl -s --max-time 60 "$HOST/$entry?cb=$TS" -o "$TMP/entry.js"
{ grep -oE 'assets/[A-Za-z0-9_.-]+[.](js|css)' "$TMP/entry.js";
  grep -oE 'assets/[A-Za-z0-9_.-]+[.](js|css)' "$TMP/index.html"; } | sort -u > "$TMP/served_assets.txt"

# ---- 2. the retained entry bundles, as the deploy tree actually holds them
# The rule keeps the newest KEEP entries. The tree is the authority on what is actually retained, so
# the list is the tree's own assets/index-*.js, ordered newest-added first where history allows.
RET=""
if [ -d "$CLONE/.git" ]; then
  git -C "$CLONE" fetch -q origin "$BRANCH" 2>/dev/null || true
  git -C "$CLONE" ls-tree -r --name-only "origin/$BRANCH" 2>/dev/null | grep -E '^assets/index-.*[.]js$' | sort > "$TMP/tree_entries.txt"
  git -C "$CLONE" log --format='%ct' --diff-filter=A --name-only "origin/$BRANCH" -- 'assets/index-*.js' 2>/dev/null \
    | awk 'NF==2{ts=$1} NF==1 && !seen[$1]++{print ts" "$1}' | sort -rn | awk '{print $2}' > "$TMP/added_order.txt"
  : > "$TMP/retained.txt"
  while read -r e; do
    grep -qx "$e" "$TMP/tree_entries.txt" && echo "$e" >> "$TMP/retained.txt"
  done < "$TMP/added_order.txt"
  while read -r e; do
    grep -qx "$e" "$TMP/retained.txt" || echo "$e" >> "$TMP/retained.txt"
  done < "$TMP/tree_entries.txt"
  if [ -s "$TMP/retained.txt" ]; then RET=run; else
    RET="NOT-RUN: origin/$BRANCH holds no built assets/index-*.js (that branch is source, not build output), so no retained list can be derived from it"
  fi
else
  RET="NOT-RUN: no local clone at $CLONE, so the retained list cannot be derived"
fi

if [ "$RET" = "run" ]; then
  xargs -P 8 -I{} sh -c 'o=$(printf "%s" "{}" | tr "/" "_"); curl -s --max-time 60 "'"$RETHOST"'/{}?cb='"$TS"'" -o "'"$TMP"'/$o.bin"' < "$TMP/retained.txt"
  while read -r e; do
    o=$(printf '%s' "$e" | tr '/' '_')
    grep -oE 'assets/[A-Za-z0-9_.-]+[.](js|css)' "$TMP/$o.bin" 2>/dev/null | sed "s|\$| $e|" >> "$TMP/retained_assets.txt"
  done < "$TMP/retained.txt"
fi

# ---- 3. every check, one parallel pass
{ sed "s|^|$HOST |" "$TMP/served_assets.txt"
  printf '%s %s\n' "$HOST" "$entry"
  sed "s|^|$RETHOST |" "$TMP/retained.txt"
  awk -v h="$RETHOST" '{print h" "$1}' "$TMP/retained_assets.txt"; } | sort -u > "$TMP/checks.txt"
awk '{print $1"/"$2}' "$TMP/checks.txt" > "$TMP/urls.txt"
xargs -P 12 -I{} sh -c 'u="{}"; printf "%s %s\n" "$(curl -sI -o /dev/null --max-time 25 -w "%{http_code}" "$u")" "$u"' < "$TMP/urls.txt" > "$TMP/codes.txt"

sok=$(awk -v h="$HOST" 'NR==FNR{c[$2]=$1;next} {u=h"/"$1; if ((u in c) && c[u]=="200") n++} END{print n+0}' "$TMP/codes.txt" "$TMP/served_assets.txt")
stot=$(wc -l < "$TMP/served_assets.txt")
ecode=$(awk -v u="$HOST/$entry" '$2==u{print $1}' "$TMP/codes.txt")
echo "served entry: $ecode; its $stot named assets: $sok answer 200"

if [ "$RET" = "run" ]; then
  nret=$(wc -l < "$TMP/retained.txt")
  rok=$(awk -v h="$RETHOST" 'NR==FNR{r[h"/"$1]=1;next} ($2 in r)&&$1=="200"{n++} END{print n+0}' "$TMP/retained.txt" "$TMP/codes.txt")
  ratot=$(awk '{print $1}' "$TMP/retained_assets.txt" | sort -u | wc -l)
  raok=$(awk -v h="$RETHOST" 'NR==FNR{a[h"/"$1]=1;next} ($2 in a)&&$1=="200"{n++} END{print n+0}' "$TMP/retained_assets.txt" "$TMP/codes.txt")
  echo "retained entries on $RETHOST from origin/$BRANCH: $rok of $nret answer 200 (rule allows $KEEP in the tree); assets they name: $raok of $ratot answer 200"
else
  echo "retained entries: $RET"
fi

bad=$(awk '$1!="200"{printf "%s(%s) ", $2, $1}' "$TMP/codes.txt")
if [ -n "$bad" ]; then
  echo "RESULT FAIL: $bad"
  echo "DOES NOT COVER: rendering, page copy, console errors, or runtime data files. Bytes served only."
  exit 1
fi
if [ "$RET" != "run" ]; then
  echo "RESULT INCOMPLETE: the served entry and its assets pass, but the retained-entry checks did not run. This is not a pass."
  echo "DOES NOT COVER: rendering, page copy, console errors, or runtime data files. Bytes served only."
  exit 3
fi
echo "RESULT pass"
echo "DOES NOT COVER: rendering, page copy, console errors, or runtime data files. Bytes served only."
