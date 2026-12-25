#!/bin/bash
# Carry the jobs feed to both hosts, and the cv files to the build input (owner, 2026-12-10).
#
# Routing, confirmed with the deploy lane:
#   jobs -> main     as jobs/*.json and jobs/countries/**   (deploy rsync excludes these, so they
#                                                           survive to github.io)
#   jobs -> cf-root  as public/jobs/...                     (repo copy; Cloudflare builds it for pages.dev)
#   cv   -> source   as public/cv/...                       (build input; never main, because a
#                                                           publish would rsync over cv on main)
#   cv   -> cf-root  as public/cv/...                       (what pages.dev serves: Cloudflare builds
#                                                           cf-root's public/ tree, so a cv carry that
#                                                           stops at source leaves the cv page a
#                                                           generation behind on pages.dev while
#                                                           github.io has today's - 04:35-04:46 today)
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
  # The gate reads the bytes being pushed (owner, 2026-12-11). It used to run in build.py with no
  # --base, which meant the repo copy: a run that had not refreshed it validated yesterday's
  # consistent files and passed, and an inconsistent index reached github.io that way. Three things
  # now hold: the staged tree must be the tree that was built, the check must pass on the staged
  # tree, and the check must report the hash of the staged tree it read.
  sha_src=$(python3 -c "import sys;sys.path.insert(0,'$REPO/jobs');import check_feed;print(check_feed.tree_sha('$REPO/jobs'))")
  sha_wt=$(python3 -c "import sys;sys.path.insert(0,'$REPO/jobs');import check_feed;print(check_feed.tree_sha('$wt/$dest'))")
  if [ "$sha_src" != "$sha_wt" ]; then
    echo "FAIL $label: staged tree is not the built tree ($sha_wt vs $sha_src)"; return 1
  fi
  if ! python3 "$REPO/jobs/check_feed.py" --base "$wt/$dest" --expect-sha "$sha_wt" > /tmp/check-feed-$label.log 2>&1; then
    echo "FAIL $label: feed check refused the staged tree: $(tail -3 /tmp/check-feed-$label.log | tr '\n' ' ')"; return 1
  fi
  echo "$label: check ok on the staged tree $sha_wt"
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
  local rc=0 t br wt b
  # Two destinations, one copy. source is the build input; cf-root is what pages.dev serves, because
  # Cloudflare builds cf-root's public/ tree. A carry that stops at source leaves pages.dev printing
  # yesterday's date on the cv page while github.io has today's (04:35-04:46 today).
  for t in source:/tmp/ng/push-src cf-root:/tmp/ng/push-cf-cv; do
    br=${t%%:*}; wt=${t##*:}
    git -C "$SRC" fetch -q origin "$br" || { echo "FAIL fetch $br"; rc=1; continue; }
    rm -rf "$wt"; git -C "$SRC" worktree prune >/dev/null 2>&1; git -C "$SRC" worktree add -q -f --detach "$wt" "origin/$br" || { echo "FAIL worktree $br"; rc=1; continue; }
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
      [ -e "$REPO/cv/$b" ] || { git -C "$wt" rm -q "public/cv/$b"; echo "cv ($br): removed $b (no records behind it)"; }
    done
    if [ -z "$(git -C "$wt" status --porcelain)" ]; then echo "cv ($br): nothing to push"; continue; fi
    git -C "$wt" add public/cv >/dev/null
    git -C "$wt" commit -q -m "cv: requirement records rebuilt, vocabulary $CV_MD5" || { echo "FAIL commit $br"; rc=1; continue; }
    if ! git -C "$wt" push -q origin "HEAD:$br"; then
      echo "cv ($br): push rejected, fetching and retrying on top"
      git -C "$wt" fetch -q origin "$br" && git -C "$wt" rebase -q "origin/$br" && git -C "$wt" push -q origin "HEAD:$br" || { echo "FAIL push $br"; rc=1; continue; }
    fi
    echo "cv ($br): pushed $(git -C "$wt" rev-parse --short HEAD)"
  done
  return $rc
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

# cv: the same check on the file a cv carry has to reach on both hosts. Each host stamps sets.json
# with its own build time, so the stamp cannot be compared across hosts - the set count is what says
# the list arrived, and the stamp says which build wrote it.
CV_SETS=$(jq -r '.sets | length' "$REPO/cv/sets.json" 2>/dev/null || echo 0)
for u in https://apdullah111.github.io/nursegulf/cv/sets.json https://nursegulf.pages.dev/cv/sets.json; do
  got=$(curl -s -m 25 "$u" | jq -r '((.sets | length) | tostring) + " sets, built_at " + (.built_at // "none")' 2>/dev/null)
  case "$got" in
    "$CV_SETS "*) echo "VERIFIED cv $u $got";;
    *) echo "PENDING cv $u serves $got (carried $CV_SETS sets)";;
  esac
done
exit $fail
