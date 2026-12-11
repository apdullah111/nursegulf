#!/bin/bash
# Carry the jobs feed to both hosts, and the cv files to the build input (owner, 2026-12-10).
#
# Routing, confirmed with the deploy lane:
#   jobs -> main     as jobs/*.json and jobs/countries/**   (deploy rsync excludes these, so they
#                                                           survive to github.io)
#   jobs -> cf-root  as public/jobs/...                     (repo copy; Cloudflare builds it for pages.dev)
#   cv   -> source   as public/cv/...                       (build input; never main, never cf-root,
#                                                           because a publish would rsync over cv on main)
#
# Rules this script keeps: every push starts from a freshly fetched tip in a throwaway worktree, one
# commit per branch pushed once, never a force-push, and on a rejected push it fetches and commits on
# top rather than retrying the same push. Verification reads the served file, not the commit.
set -uo pipefail
REPO=${REPO:-/tmp/ng/repo}
SRC=${SRC:-/tmp/ng/src}
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/nursegulf_deploy -o IdentitiesOnly=yes -o StrictHostKeyChecking=no"
STAMP=$(jq -r .generated_at "$REPO/jobs/manifest.json") || { echo "FAIL no manifest"; exit 1; }
TOTAL=$(jq -r .total "$REPO/jobs/manifest.json")
CV_MD5=$(md5sum "$REPO/cv/vocabulary.json" 2>/dev/null | cut -d' ' -f1)
echo "carrying $STAMP total=$TOTAL"

push_branch() { # $1 branch, $2 worktree, $3 source dir under branch, $4 label
  local br=$1 wt=$2 dest=$3 label=$4
  git -C "$REPO" fetch -q origin "$br" || { echo "FAIL fetch $br"; return 1; }
  rm -rf "$wt"; git -C "$REPO" worktree prune >/dev/null 2>&1; git -C "$REPO" worktree add -q -f --detach "$wt" "origin/$br" || { echo "FAIL worktree $br"; return 1; }
  mkdir -p "$wt/$dest/countries"
  cp "$REPO/jobs/index.json" "$REPO/jobs/manifest.json" "$wt/$dest/"
  cp "$REPO"/jobs/countries/*.json "$wt/$dest/countries/"
  if [ -z "$(git -C "$wt" status --porcelain)" ]; then echo "$label: nothing to push"; return 0; fi
  git -C "$wt" add "$dest/index.json" "$dest/manifest.json" "$dest/countries" >/dev/null
  git -C "$wt" commit -q -m "jobs: feed $STAMP" || { echo "FAIL commit $br"; return 1; }
  if ! git -C "$wt" push -q origin "HEAD:$br"; then
    echo "$label: push rejected, fetching and retrying on top"
    git -C "$wt" fetch -q origin "$br" && git -C "$wt" rebase -q "origin/$br" && git -C "$wt" push -q origin "HEAD:$br" || { echo "FAIL push $br"; return 1; }
  fi
  echo "$label: pushed $(git -C "$wt" rev-parse --short HEAD)"
}

push_cv() {
  [ "${NG_PUSH_CV:-0}" = "1" ] || { echo "cv: skipped (NG_PUSH_CV not set)"; return 0; }
  git -C "$SRC" fetch -q origin source || { echo "FAIL fetch source"; return 1; }
  local wt=/tmp/ng/push-src
  rm -rf "$wt"; git -C "$SRC" worktree prune >/dev/null 2>&1; git -C "$SRC" worktree add -q -f --detach "$wt" origin/source || { echo "FAIL worktree source"; return 1; }
  mkdir -p "$wt/public/cv"
  cp "$REPO"/cv/req-*.json "$wt/public/cv/"
  # sets.json travels with the files it describes (owner, 2026-12-11). It is the list the page reads
  # to decide which countries have a set, so a mirror that carried the records and left the list
  # behind would reintroduce the fault that put it in the build: a list that describes a directory
  # that has moved on.
  [ -f "$REPO/cv/sets.json" ] && cp "$REPO/cv/sets.json" "$wt/public/cv/"
  # The feed's cv/ directory is the truth about which countries have records: a file in the tree
  # with no counterpart here is a country whose records are gone (Qatar and Oman today), and a
  # correct header on a file that should not exist is the tidier version of the same fault.
  for f in "$wt"/public/cv/req-*.json; do
    [ -e "$f" ] || continue
    b=$(basename "$f")
    [ -e "$REPO/cv/$b" ] || { git -C "$wt" rm -q "public/cv/$b"; echo "cv: removed $b (no records behind it)"; }
  done
  if [ -z "$(git -C "$wt" status --porcelain)" ]; then echo "cv: nothing to push"; return 0; fi
  git -C "$wt" add public/cv >/dev/null
  git -C "$wt" commit -q -m "cv: requirement records rebuilt, vocabulary $CV_MD5" || { echo "FAIL commit source"; return 1; }
  git -C "$wt" push -q origin HEAD:source || { echo "FAIL push source"; return 1; }
  echo "cv: pushed $(git -C "$wt" rev-parse --short HEAD)"
}

fail=0
push_branch main   /tmp/ng/push-main   jobs         "main"   || fail=1
push_branch cf-root /tmp/ng/push-cf    public/jobs  "cf-root" || fail=1
push_cv || fail=1

# Verify from the served file, never from the commit.
for u in https://apdullah111.github.io/nursegulf/jobs/manifest.json https://nursegulf.pages.dev/jobs/manifest.json; do
  got=$(curl -s -m 25 "$u" | jq -r '.generated_at // "unreadable"' 2>/dev/null)
  if [ "$got" = "$STAMP" ]; then echo "VERIFIED $u $got"; else echo "PENDING $u serves $got (pushed $STAMP)"; fi
done
exit $fail
