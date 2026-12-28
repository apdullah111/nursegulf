#!/bin/bash
# publish-lock-ref.sh - the publish lock as a REF in the repository, so a lane in another sandbox can
# see it. A file in /tmp is invisible to a feed lane pushing from its own box, and those are the pushes
# that caused today's two divergences (main, 28 December 2026).
#
#   take  <remote> <ref>   write the lock; the commit's own date is the start time
#   clear <remote> <ref>   remove it
#   age   <remote> <ref>   print the lock's age in seconds, or nothing when there is no lock
#
# Nothing here may stop a publish: take and clear are best effort and always exit 0. The lock's age is
# what makes it bounded - a publish that dies without clearing leaves a ref that every reader treats as
# stale once it is older than the hold helper's --max-age.
set -u
cmd=${1:-}; remote=${2:-}; ref=${3:-}
case "$cmd" in
  take)
    [ -n "$remote" ] && [ -n "$ref" ] || exit 0
    tree=$(git hash-object -t tree /dev/null 2>/dev/null) || exit 0
    msg="publish lock ${PUB_RUN_ID:-unknown} $(date -u +%Y-%m-%dT%H:%M:%SZ) host=$(hostname 2>/dev/null || echo unknown)"
    sha=$(printf '%s\n' "$msg" | GIT_AUTHOR_NAME=publish-lock GIT_AUTHOR_EMAIL=publish-lock@local \
          GIT_COMMITTER_NAME=publish-lock GIT_COMMITTER_EMAIL=publish-lock@local \
          git commit-tree "$tree" -F - 2>/dev/null) || exit 0
    [ -n "$sha" ] || exit 0
    if GIT_SSH_COMMAND="${GIT_SSH_COMMAND:-}" git push -q -f "$remote" "$sha:$ref" 2>/dev/null; then
      echo "publish-lock-ref: taken $ref at $sha"
    else
      echo "publish-lock-ref: WARN could not write $ref - the publish continues, and lanes fall back to the local file"
    fi
    exit 0;;
  clear)
    [ -n "$remote" ] && [ -n "$ref" ] || exit 0
    if git push -q --delete "$remote" "$ref" 2>/dev/null; then
      echo "publish-lock-ref: cleared $ref"
    fi
    exit 0;;
  age)
    [ -n "$remote" ] && [ -n "$ref" ] || exit 0
    if git fetch -q --no-tags "$remote" "+$ref:refs/publish-lock-seen" 2>/dev/null; then
      ct=$(git log -1 --format=%ct refs/publish-lock-seen 2>/dev/null)
      if [ -n "$ct" ]; then echo $(( $(date +%s) - ct )); fi
    fi
    exit 0;;
  *)
    echo "usage: publish-lock-ref.sh take|clear|age <remote> <ref>" >&2; exit 0;;
esac
