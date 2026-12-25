#!/bin/bash
# Deploy and publish with the served-tree audit as a hard gate, in two phases.
#
# The fault this exists for: HTML and hashed assets are separate files, swapped by one push and
# served per-file through a CDN. A reader who gets the new HTML before the chunk it names is
# reachable sees a page whose entry 404s. The page's own bootstrap now catches that, but catching a
# failure is worse than never having one: so the assets go up first, and the HTML that references
# them only goes up once the new entry chunk answers 200 from the live URL. Old HTML keeps working
# through the window because the tree retains the previous build's assets.
#
# usage: deploy-publish.sh <dist-dir> <tree-dir> <commit-message>
set -uo pipefail
DIST=${1:?dist dir}; TREE=${2:?tree dir}; MSG=${3:?commit message}
URL=git@github.com:apdullah111/nursegulf.git
SITE=https://apdullah111.github.io/nursegulf
POLL_TRIES=${POLL_TRIES:-60}
POLL_WAIT=${POLL_WAIT:-5}
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"

# Every publish names the source commit it was built from, and that name is a claim a reader can
# check. A publish whose message omits it leaves provenance unbound, and nothing downstream says so:
# the check goes quiet and looks healthy. So the message must END with "(source <sha>)". The assets
# companion commit is this same message with " (assets)" appended, so it carries the name too.
if ! printf '%s' "$MSG" | grep -Eq '\(source [0-9a-f]{7,40}\)[[:space:]]*$'; then
  echo "STOPPED: the commit message does not end with the source commit it was built from." >&2
  echo "         Write it as '<what changed> (source <sha>)', e.g. '... (source 74f7d884)'." >&2
  echo "         Nothing fetched, nothing committed, nothing pushed." >&2
  exit 1
fi

# Nothing publishes unless CI says the source it was built from is green.
#
# The deploy pushes straight to main, and GitHub Pages deploys from main, so the "build and smoke"
# job on the source branch gates nothing on its own: a commit whose build:site fails can still reach
# a reader, and did on 9 December. The gate belongs where the publish happens, and it fails closed.
# A run that has not appeared yet, a conclusion that is anything but success, an API that will not
# answer, and a wait that runs out all stop the publish rather than pass it. "No answer yet" is not
# a pass; that is the same defect as a check that cannot fail, in a new place.
SRC=$(printf '%s' "$MSG" | sed -n 's/.*(source \([0-9a-f]\{7,40\}\))[[:space:]]*$/\1/p')
if [ -z "$SRC" ]; then
  echo "STOPPED: could not read the source sha out of the message. Nothing committed, nothing pushed." >&2
  exit 1
fi
# The head_sha query parameter only matches a full 40-character sha, and a publish names the short
# one, so the list is filtered on the branch and matched on the prefix here. A query that silently
# returns nothing because the sha was short is the same "no answer reads as a pass" defect.
API="https://api.github.com/repos/apdullah111/nursegulf/actions/runs?branch=source&per_page=100"
CI_TRIES=${CI_TRIES:-40}
CI_SECS=${CI_SECS:-15}

# Pre-flight. An unauthenticated caller gets 60 Actions requests an hour, and a spent allowance
# answers 403. Reading the allowance first and waiting out the reset is honest; spending forty
# attempts against a 403 is not, because every one of them reads as "no run yet" and sends whoever
# looks at the log hunting a broken build that does not exist. A token would raise the ceiling to
# 5,000 an hour and is the better fix when one is available.
rl=$(curl -sS --max-time 20 -H 'Accept: application/vnd.github+json' \
      https://api.github.com/rate_limit 2>/dev/null | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    print("")
    raise SystemExit
c = d.get("resources", {}).get("core", {})
print("%s %s" % (c.get("remaining", ""), c.get("reset", "")))
' 2>/dev/null)
rl_remaining=${rl%% *}
rl_reset=${rl##* }
if [ -n "$rl_remaining" ] && [ "$rl_remaining" = "0" ]; then
  rl_wait=$(( ${rl_reset:-0} - $(date +%s) + 5 ))
  [ "$rl_wait" -lt 5 ] && rl_wait=5
  echo "== ci gate: the anonymous Actions allowance is spent (0 of 60 left); waiting ${rl_wait}s for the reset at $(date -d @${rl_reset:-0} '+%H:%M:%S' 2>/dev/null)"
  sleep "$rl_wait"
fi

ci_conclusion=""
for i in $(seq 1 "$CI_TRIES"); do
  code=$(curl -sS --max-time 20 -H 'Accept: application/vnd.github+json' \
           -o /tmp/ci-body.$$ -D /tmp/ci-head.$$ -w '%{http_code}' "$API" 2>/dev/null)
  body=$(cat /tmp/ci-body.$$ 2>/dev/null)
  if [ "$code" = "403" ] || [ "$code" = "429" ]; then
    rl_left=$(grep -i '^x-ratelimit-remaining:' /tmp/ci-head.$$ | tr -d '\r' | awk '{print $2}')
    rl_at=$(grep -i '^x-ratelimit-reset:' /tmp/ci-head.$$ | tr -d '\r' | awk '{print $2}')
    echo "STOPPED: the Actions API answered $code, so the gate has no trustworthy answer." >&2
    echo "         rate limit: ${rl_left:-unknown} left, reset at $(date -d @${rl_at:-0} '+%H:%M:%S' 2>/dev/null || echo unknown)." >&2
    echo "         Nothing committed, nothing pushed. Publish again after the reset." >&2
    rm -f /tmp/ci-body.$$ /tmp/ci-head.$$
    exit 1
  fi
  if [ -n "$body" ] && [ "$code" = "200" ]; then
    ci_conclusion=$(printf '%s' "$body" | python3 -c '
import json, sys
sha = sys.argv[1]
try:
    d = json.load(sys.stdin)
except Exception:
    print("")
    raise SystemExit
runs = [r for r in d.get("workflow_runs", [])
        if r.get("name") == "build and smoke" and str(r.get("head_sha", "")).startswith(sha)]
done = [r for r in runs if r.get("status") == "completed"]
if done:
    print(done[0].get("conclusion") or "null")
' "$SRC" 2>/dev/null)
    case "$ci_conclusion" in
      success)
        echo "== ci gate: build and smoke on $SRC is success"
        break
        ;;
      "")
        echo "  ci gate: waiting for a completed build and smoke run on $SRC ($i/$CI_TRIES)"
        ;;
      *)
        echo "STOPPED: CI for source $SRC concluded '$ci_conclusion', not success." >&2
        echo "         Nothing committed, nothing pushed. Fix the build, push, then publish again." >&2
        exit 1
        ;;
    esac
  else
    echo "  ci gate: no usable answer from the Actions API (http ${code:-none}, $i/$CI_TRIES)"
  fi
  sleep "$CI_SECS"
done
rm -f /tmp/ci-body.$$ /tmp/ci-head.$$
if [ "$ci_conclusion" != "success" ]; then
  echo "STOPPED: no completed successful build and smoke run for source $SRC after $((CI_TRIES * CI_SECS))s." >&2
  echo "         An unanswered gate is not a pass. Nothing committed, nothing pushed." >&2
  exit 1
fi

# The tree is a checkout of main, and main is not written only by this script: the forms and documents
# collectors commit their own output there on a schedule, straight to main, without touching source.
# A tree that has fallen behind still builds and still commits, and then the push is rejected - a green
# build that published nothing, with every status line looking successful until the last one. So fetch
# first and take the fast-forward while the tree is still clean, before rsync writes the build over it.
# When the histories have diverged the only ways past are a merge or a force, and neither belongs to a
# deploy: refuse, say why, and leave the tree exactly as it was.
(
  cd "$TREE" || exit 1
  git fetch -q "$URL" main || { echo "STOPPED: could not fetch main. Nothing committed, nothing pushed." >&2; exit 1; }
  behind=$(git rev-list --count HEAD..FETCH_HEAD 2>/dev/null || echo 0)
  ahead=$(git rev-list --count FETCH_HEAD..HEAD 2>/dev/null || echo 0)
  if [ "$behind" -gt 0 ] && [ "$ahead" -gt 0 ]; then
    echo "STOPPED: the deploy tree has diverged from origin/main ($behind behind, $ahead ahead)." >&2
    echo "         Refusing to publish: a merge or a force is a person's decision, not a deploy's." >&2
    echo "         Nothing committed, nothing pushed. Reconcile the tree, then run again." >&2
    exit 1
  fi
  if [ "$behind" -gt 0 ]; then
    if ! git merge --ff-only -q FETCH_HEAD; then
      echo "STOPPED: could not fast-forward the deploy tree to origin/main. Nothing committed, nothing pushed." >&2
      exit 1
    fi
    echo "== deploy tree was $behind commit(s) behind main; fast-forwarded to $(git log --oneline -1)"
  fi
) || exit 1

bash /downloads/nightly/deploy-rsync.sh "$DIST" "$TREE"
status=$?
if [ "$status" -ne 0 ]; then
  echo "STOPPED: deploy-rsync exited $status. Nothing committed, nothing pushed." >&2
  exit "$status"
fi

bash /downloads/nightly/prune-assets.sh "$TREE"
prune_status=$?
if [ "$prune_status" -ne 0 ]; then
  echo "STOPPED: prune-assets exited $prune_status. Nothing committed, nothing pushed." >&2
  exit "$prune_status"
fi

cd "$TREE" || exit 1

# Collector-owned output, taken from origin/main instead of from the build.
#
# documents/ and forms/ are written by two bots that commit straight to main, and the build copies
# them out of source, which keeps its own older copy. So a publish would carry yesterday's manifests
# over today's quarantines and silently undo a bot: that is how a page came to link a file the
# collector had already withdrawn. These paths are the bots' to own. After rsync has laid the build
# down, put main's version back and say which files that rescued.
# Data only. The two generated HTML pages are NOT taken from main: the build rewrites their asset
# references to this build's entry chunk, so restoring main's copy would leave /documents/ and /forms/
# pointing at the previous bundle while every other page moved on - the page still loads, on old code,
# and the day prune-assets drops that bundle it stops loading at all.
BOT_PATHS="documents/manifest.json documents/state.json documents/log.jsonl documents/catalog.json documents/files forms/manifest.json forms/state.json forms/log.jsonl forms/files public/documents/files public/forms/files"
restored=$(git diff --name-only FETCH_HEAD -- $BOT_PATHS 2>/dev/null)
if [ -n "$restored" ]; then
  for p in $BOT_PATHS; do
    if git cat-file -e "FETCH_HEAD:$p" 2>/dev/null; then
      git checkout -q FETCH_HEAD -- "$p" || { echo "STOPPED: could not restore $p from origin/main. Nothing committed, nothing pushed." >&2; exit 1; }
    fi
  done
  echo "== restored collector-owned output from origin/main, so this publish cannot undo a quarantine:"
  echo "$restored" | sed 's/^/     /' | head -20
  echo "     ($(echo "$restored" | wc -l | tr -d ' ') path(s))"
fi

git add -A

# Phase one: everything that is not HTML. The pages still name the previous build's chunks, which
# are still in the tree, so nothing a reader can load is broken by this commit.
git reset -q -- '*.html' 2>/dev/null || true
if git diff --cached --quiet; then
  echo "== phase 1: no non-HTML change to publish"
else
  git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "$MSG (assets)"
  commit_status=$?
  if [ "$commit_status" -ne 0 ]; then
    echo "STOPPED: the assets commit failed. Nothing pushed." >&2
    exit "$commit_status"
  fi
  git push "$URL" HEAD:main || { echo "STOPPED: the assets push failed." >&2; exit 1; }
  echo "PUBLISHED (assets): $(git log --oneline -1)"
fi

# Wait for the entry chunk this build's HTML names to answer from the live site. If it never does,
# the HTML stays where it is: the site keeps serving the previous build, which is intact, instead
# of switching to a page whose script is not there.
entry=$(grep -o 'assets/index-[A-Za-z0-9_-]*\.js' "$DIST/index.html" | head -1)
if [ -n "$entry" ]; then
  ok=0
  for i in $(seq 1 "$POLL_TRIES"); do
    code=$(curl -s -o /dev/null -w '%{http_code}' "$SITE/$entry?p=$i" || echo 000)
    if [ "$code" = "200" ]; then ok=1; echo "== entry live: $entry answered 200 on try $i"; break; fi
    sleep "$POLL_WAIT"
  done
  if [ "$ok" -ne 1 ]; then
    echo "STOPPED: $entry did not answer 200 from $SITE; the HTML was not pushed." >&2
    exit 1
  fi
else
  echo "== no entry chunk in dist/index.html; nothing to wait for"
fi

# Phase two: the pages.
git add -A
if git diff --cached --quiet; then
  echo "== phase 2: no page change to publish"
else
  git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "$MSG"
  commit_status=$?
  if [ "$commit_status" -ne 0 ]; then
    echo "STOPPED: the pages commit failed. Nothing pushed." >&2
    exit "$commit_status"
  fi
  git push "$URL" HEAD:main || { echo "STOPPED: the pages push failed." >&2; exit 1; }
  echo "PUBLISHED (pages): $(git log --oneline -1)"
fi

# ---- the site has to answer for the tree -------------------------------------------------------
# A page deleted from the tree can keep answering 200 from an edge copy the origin no longer has.
# The only test is the same URL twice: as written, and with a query string the edge has never seen.
# The retired ids are probed by name because they are absent from the sitemap, so a crawl of the
# sitemap alone would call a stale site clean. The two classes are not the same claim: a published
# path answering differently blocks the publish; a withdrawn path still answering from a stale edge
# copy is reported and does not, because that copy can be one we have no lever to clear and blocking
# every publish on it would stop the site improving until the host changes.
PROBE=/downloads/nightly/check-served-probe.mjs
RETIRED=/downloads/nightly/retired-ids.txt
if [ -f "$PROBE" ]; then
  probe_ok=0
  for i in 1 2 3 4 5 6; do
    if node "$PROBE" --base "$SITE" --sitemap --retired-file "$RETIRED"; then probe_ok=1; break; fi
    echo "== served probe disagreed on try $i; re-probing in 20s"
    sleep 20
  done
  if [ "$probe_ok" -ne 1 ]; then
    echo "STOPPED: the served site does not answer for the tree; the paths are named above." >&2
    exit 1
  fi
else
  echo "== no served probe at $PROBE; this publish was not gated on the site answering"
fi

# ---- phase three: the pages.dev origin ----------------------------------------------------------
# pages.dev is built by Cloudflare from the cf-root branch. That is a different ref, not a second
# host of the same one: writing main alone reaches github.io and leaves the main site on an older
# generation, which is how a week of green same-generation checks compared two hosts while only one
# of them was being written. Same source commit, same subject naming it, same run. A publish that
# reaches one host is not a publish.
if [ "${SKIP_CFROOT:-0}" = "1" ]; then
  echo "== phase 3: skipped by SKIP_CFROOT"
else
  export CFROOT_LOG="${CFROOT_LOG:-/tmp/publish-cfroot.log}"
  if bash /downloads/publish-cfroot.sh "$MSG"; then
    echo "PUBLISHED (pages.dev): $(git -C /downloads/root-tree log --oneline -1)"
    # Both trees are pushed. That is not the same as both hosts serving the same site: pages.dev is
    # built by Cloudflare after the push, and twice on 11 Dec a publish reported success while the
    # two hosts were on different builds. So the last thing a publish does is read what a reader
    # receives on both, with a bounded wait for the Cloudflare build.
    if ! bash /downloads/nightly/check-hosts-agree.sh; then
      echo "STOPPED: both trees were pushed but the two hosts do not serve the same site; the table above says which file and what each host said." >&2
      exit 1
    fi
  else
    echo "STOPPED: main was published but the pages.dev tree was not; the two hosts are now on different generations." >&2
    exit 1
  fi
fi
