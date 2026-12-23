#!/bin/bash
# The pages.dev half of a publish.
#
# pages.dev is built by Cloudflare from the cf-root branch, which nothing writes unless this runs.
# A publish that writes only main reaches github.io and leaves the main site on an older generation:
# the same fault that made a week of green same-generation checks compare two hosts fed by two refs
# while only one was being written. So a publish runs this after the main phases, from the same
# source commit, with the same subject line naming that commit.
#
# usage: publish-cfroot.sh "<commit message ending (source <sha>)>"
#
# Never exercise this against cf-root to see what it does. A check that a run would be a no-op, or
# that a change builds, runs on a scratch branch or on a copy of the tree; only a real carry touches
# the branch Cloudflare builds.
set -uo pipefail
MSG=${1:?commit message}
PUB=/downloads/pub
RT=/downloads/root-tree
LOG=${CFROOT_LOG:-/tmp/publish-cfroot.log}
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
: > "$LOG"

step() { printf '%s\n' "== $*" >> "$LOG"; }

step "sync source into the root tree"
# Collector-owned paths are not synced: the jobs lane pushes them to cf-root itself, and source's copy
# is a stale mirror. Without this the pages.dev half of a publish put a 9-row demonstrator feed over the
# 21 rows the collector had carried, which is the same fault the main-side exclude fixes, one host over.
COLLECTOR_EXCLUDES=(--exclude=jobs/ --exclude=scholarships/ --exclude=diplomas/ --exclude=forms/manifest.json --exclude=forms/state.json --exclude=forms/files/)
for d in public src scripts docs; do
  [ -d "$PUB/$d" ] || continue
  rsync -a "${COLLECTOR_EXCLUDES[@]}" "$PUB/$d/" "$RT/$d/" >> "$LOG" 2>&1 || { echo "STOPPED: rsync $d failed" >&2; exit 1; }
done
# forms/ sits outside public/ in the source tree, so it was never synced and pages.dev kept serving
# whatever page the root tree last had - on 11 Dec that was a forms page whose canonical and ten links
# still named github.io's /nursegulf/ base. The page and its stylesheet are build output, not collector
# data: the manifest and files/ stay the collectors' own and are not synced here.
for f in forms/index.html forms/forms.css; do
  [ -f "$PUB/$f" ] || continue
  mkdir -p "$RT/$(dirname "$f")"
  cp "$PUB/$f" "$RT/$f" >> "$LOG" 2>&1 || { echo "STOPPED: could not sync $f" >&2; exit 1; }
done

step "the root tree's own settings"
bash /downloads/cfroot-site-origin.sh >> "$LOG" 2>&1 || { echo "STOPPED: the root tree's own settings did not apply" >&2; exit 1; }
if ! grep -q "const BASE = '/';" "$RT/scripts/prerender.mjs" || ! grep -q "base: '/'," "$RT/vite.config.ts" || ! grep -q "SITE_ORIGIN = 'https://nursegulf.pages.dev'" "$RT/scripts/site.mjs"; then
  echo "STOPPED: the root tree is carrying the wrong path base or the wrong origin." >&2
  exit 1
fi

# The three files the build rewrites: the synced copy must be the one source committed, not the one
# a build left lying in the working tree.
for f in public/cv/sets.json public/cv/profile.json public/sitemap.xml; do
  git -C "$PUB" show HEAD:"$f" > "$RT/$f" 2>/dev/null || true
done

cd "$RT" || exit 1
if [ -z "$(git status --porcelain)" ]; then
  step "nothing to carry: the root tree already matches source"
  echo "cf-root already carries source: nothing pushed"
  exit 0
fi

step "build"
rm -f /downloads/.build-ok-root
bash /downloads/build-root.sh "$LOG" >> "$LOG" 2>&1 || { echo "STOPPED: the root build did not start" >&2; exit 1; }
for _ in $(seq 1 60); do
  [ -f /downloads/.build-ok-root ] && break
  grep -q '^EXIT=' "$LOG" && break
  sleep 5
done
if [ ! -f /downloads/.build-ok-root ]; then
  echo "STOPPED: the root build failed; see $LOG" >&2
  tail -5 "$LOG" >&2
  exit 1
fi

# THE PUBLISH DOES NOT COMMIT A COLLECTOR'S FILE (23 December).
# forms/manifest.json is the sweep's own record. The collector writes it, commits it to main and
# carries it to this branch; the build's emit step reads it to render the page and, when no probe ran,
# rewrites it in the tree from state that is already one generation behind the file it was given.
# Committing that rewrite is how pages.dev came to serve a notice dated 22 December while the manifest
# it was built from said 23 December: the emit did exactly what it was told, and then the publish
# replaced the collector's file with a render of it. The build reads this file; it does not write it
# back. Restore the branch's own copy - the collector's, already carried here - after the last writer
# and before staging.
#
# Enumerated rather than sampled: the only collector-owned paths the build writes in this tree are
# forms/manifest.json and forms/state.json. forms/state.json is a carry! row and is placed from main
# after the build above; forms/index.html is a page, and the page main carries is the one committed.
# Nothing else the build writes is collector-owned: stamp-feeds.mjs stamps only dist/courses/index.json
# and documents-bundle.mjs writes only src/generated/documents.ts. If a collector-owned path is added
# to that set later, it belongs in this list, and the staged-offender guard below will not catch it
# on its own - it only refuses paths ownership.txt knows about.
for _f in forms/manifest.json; do
  if [ -n "$(git -C "$RT" status --porcelain -- "$_f" 2>/dev/null)" ]; then
    _was=$(git -C "$RT" hash-object "$RT/$_f" 2>/dev/null || echo unreadable)
    if git -C "$RT" checkout -- "$_f" 2>>"$LOG"; then
      echo "     $_f: collector-owned, the build rewrote it ($_was -> $(git -C "$RT" hash-object "$RT/$_f" 2>/dev/null)); the branch's copy is committed, not the rewrite" >> "$LOG"
    else
      echo "STOPPED: $_f is collector-owned and the build rewrote it; restoring the branch's copy failed, and committing the rewrite would publish a manifest no sweep wrote. Nothing committed, nothing pushed." >&2
      exit 1
    fi
  fi
done

step "commit"
# the build rewrites these again; put source's committed copies back before staging
for f in public/cv/sets.json public/cv/profile.json public/sitemap.xml; do
  git -C "$PUB" show HEAD:"$f" > "$f" 2>/dev/null || true
done
git add -A >> "$LOG" 2>&1
git commit -F <(printf '%s\n' "$MSG") --quiet >> "$LOG" 2>&1 || { echo "STOPPED: commit failed" >&2; exit 1; }

step "rebase on cf-root and push"
git fetch origin cf-root --quiet >> "$LOG" 2>&1
git rebase FETCH_HEAD >> "$LOG" 2>&1 || { echo "STOPPED: rebase onto cf-root failed; resolve by hand" >&2; exit 1; }
git push git@github.com:apdullah111/nursegulf.git HEAD:cf-root >> "$LOG" 2>&1 || { echo "STOPPED: push to cf-root failed" >&2; exit 1; }
echo "cf-root pushed: $(git rev-parse --short HEAD)"
