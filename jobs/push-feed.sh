#!/bin/bash
# Carry the jobs feed to both hosts, and the cv files to the build input (owner, 2026-12-10).
#
# Routing, confirmed with the deploy lane:
#   jobs -> main     as jobs/*.json and jobs/countries/**   (deploy rsync excludes these, so they
#                                                           survive to github.io)
#   jobs -> cf-root  as public/jobs/...                     (repo copy; Cloudflare builds it for pages.dev)
#   cv   -> source AND cf-root as public/cv/...              (source is the build input; cf-root is
#                                                           what pages.dev actually serves. The old
#                                                           note said "never cf-root" and cost two
#                                                           mornings of hand-carrying: 2026-12-13 and
#                                                           2026-12-14. Never main: a publish would
#                                                           rsync over cv there.)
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
  # Never older over newer, the rule the feeds and cv already keep: a branch that holds a later
  # generation is left alone rather than rewound to this one.
  if [ -f "$wt/$dest/manifest.json" ]; then
    theirs=$(jq -r '.generated_at // empty' "$wt/$dest/manifest.json" 2>/dev/null || true)
    if [ -n "$theirs" ] && [ "$theirs" \> "$STAMP" ]; then
      echo "$label: already holds a newer generation ($theirs > $STAMP); not pushed"; return 0
    fi
  fi
  mkdir -p "$wt/$dest/countries"
  cp "$REPO/jobs/index.json" "$REPO/jobs/manifest.json" "$wt/$dest/"
  cp "$REPO"/jobs/countries/*.json "$wt/$dest/countries/"
  # The academic track is a jobs file too, and it used to travel only by hand: the page promised a
  # daily rebuild while jobs/demonstrator/index.json stood four days old (2026-12-16). Carried here,
  # in the same push as the generation it belongs to, because a file refreshed on a schedule but not
  # carried is the same lie in a different place.
  if [ -f "$REPO/jobs/demonstrator/index.json" ]; then
    mkdir -p "$wt/$dest/demonstrator"
    cp "$REPO/jobs/demonstrator/index.json" "$wt/$dest/demonstrator/"
  fi
  # A country file the built tree no longer carries must not linger in the branch: an index that
  # does not list it beside a file that still does is a mixed tree, which is the fault this carry
  # exists to avoid (2026-12-16).
  for _f in "$wt/$dest"/countries/*.json; do
    [ -e "$_f" ] || continue
    _b=$(basename "$_f")
    [ -e "$REPO/jobs/countries/$_b" ] || { rm -f "$_f"; echo "$label: removed $_b (not in the built tree)"; }
  done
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
  _add="$dest/index.json $dest/manifest.json $dest/countries"
  [ -d "$wt/$dest/demonstrator" ] && _add="$_add $dest/demonstrator"
  git -C "$wt" add $_add >/dev/null
  git -C "$wt" commit -q -m "jobs: feed $STAMP" || { echo "FAIL commit $br"; return 1; }
  if ! git -C "$wt" push -q origin "HEAD:$br"; then
    echo "$label: push rejected, fetching and retrying on top"
    git -C "$wt" fetch -q origin "$br" && git -C "$wt" rebase -q "origin/$br" && git -C "$wt" push -q origin "HEAD:$br" || { echo "FAIL push $br"; return 1; }
  fi
  echo "$label: pushed $(git -C "$wt" rev-parse --short HEAD)"
}

push_cv() {
  [ "${NG_PUSH_CV:-0}" = "1" ] || { echo "cv: skipped (NG_PUSH_CV not set)"; return 0; }
  # Both branches, not one (owner, 2026-12-14). This used to push cv to source only, on the belief
  # that pages.dev builds from source. It does not: pages.dev serves cf-root, so a carry that stopped
  # at source left the /cv/ page printing yesterday's date - twice, on 13 and 14 December, both times
  # fixed by hand at 04:35. The routing comment at the top of this file said the same wrong thing.
  # The generation being carried is main's cv/, not this checkout's (owner, 2026-12-20). The checkout
  # lagged six days behind main, so "never older over newer" compared against a stale number and
  # skipped every target: on 20 December it held 2026-12-14 files while main and cf-root both held
  # 2026-12-20, and a cv-enabled run would have carried nothing at all.
  git -C "$REPO" fetch -q origin main || { echo "FAIL cv: could not fetch origin/main"; return 1; }
  local incoming
  incoming=$(for f in $(git -C "$REPO" ls-tree --name-only origin/main:cv/ | grep -E '^req-[A-Z]{2}\.json$'); do git -C "$REPO" show "origin/main:cv/$f" | python3 -c "import json,sys;print(json.load(sys.stdin).get('built_at') or '')"; done | sort | tail -1)
  [ -n "$incoming" ] || { echo "FAIL cv: no built_at on origin/main:cv/req-*.json"; return 1; }
  local target rc=0 wt theirs
  for target in source cf-root; do
    git -C "$SRC" fetch -q origin "$target" || { echo "FAIL fetch $target"; rc=1; continue; }
    wt=/tmp/ng/push-cv-$target
    rm -rf "$wt"; git -C "$SRC" worktree prune >/dev/null 2>&1
    git -C "$SRC" worktree add -q -f --detach "$wt" "origin/$target" || { echo "FAIL worktree $target"; rc=1; continue; }
    theirs=$(python3 -c "import glob,json,sys;bs=[(json.load(open(f)).get('built_at') or '') for f in glob.glob(sys.argv[1]+'/public/cv/req-*.json')];print(max(bs) if bs else '')" "$wt")
    # Never older over newer, the same rule the feeds use.
    if [ -n "$theirs" ] && [ "$theirs" \> "$incoming" ]; then
      echo "cv: $target already holds a newer set ($theirs > $incoming); not pushed"
      continue
    fi
    mkdir -p "$wt/public/cv"
    # Copy, prune what main no longer carries, and regenerate sets.json from this tree (owner,
    # 2026-12-20). The carry used to copy main's sets.json and never compare the two trees, so a
    # mirror could hold one file set beside another generation's index and a req file pruned on main
    # survived on cf-root until someone deleted it by hand. The rule now lives in one script so it can
    # be exercised on a tree without publishing it: jobs/cv-carry-sync.sh <tree> <label> [--dry].
    if ! REPO="$REPO" bash "$REPO/jobs/cv-carry-sync.sh" "$wt" "$target"; then
      echo "FAIL cv: $target is not coherent, not pushed"; rc=1; continue
    fi
    if [ -z "$(git -C "$wt" status --porcelain)" ]; then echo "cv: $target nothing to push"; continue; fi
    git -C "$wt" add public/cv >/dev/null
    git -C "$wt" commit -q -m "cv: requirement records rebuilt, vocabulary $CV_MD5" || { echo "FAIL commit $target"; rc=1; continue; }
    if git -C "$wt" push -q origin "HEAD:$target"; then
      echo "cv: pushed $(git -C "$wt" rev-parse --short HEAD) to $target"
    else
      echo "FAIL push $target"; rc=1
    fi
  done
  return $rc
}

fail=0
push_branch main   /tmp/ng/push-main   jobs         "main"   || fail=1
push_branch cf-root /tmp/ng/push-cf    public/jobs  "cf-root" || fail=1
# Source carries the feed too (owner, 2026-12-16). The source build reads public/jobs/index.json to
# render its counts, and that copy is produced here, not by that tree's build: it is carry material,
# not a generated artefact. It had drifted to two days old and nothing noticed until a check compared
# the number the page prints with the links it can open. Carried in the same push as the generation it
# describes, and a failed carry fails this run rather than leaving the build to read whatever is there.
push_branch source /tmp/ng/push-src    public/jobs  "source" || fail=1
push_cv || fail=1

# Liveness stamp (owner, 2026-12-13), contract state/liveness/README.md. Written on main, after the
# content commit, and only when every push above succeeded - a build whose push failed must not
# leave a file claiming success. Two deviations from the contract, both because this build runs in
# the agent's sandbox rather than in Actions, and both stated in the file rather than hidden:
#   last_success  is the generation stamp the builder itself wrote (UTC), not an Actions created_at;
#                 there is no provider run record to read when there is no provider run.
#   run_url/run_id are null for the same reason.
# The file names the state it owns (the feed's generated_at), so the gate can still tell a run that
# did no work from one that did.
if [ "${fail:-0}" = "0" ]; then
  st_wt=/tmp/ng/push-main
  # Two times, two meanings (their README, and the owner's question of 13 Dec): last_success is
  # when this run finished, taken fresh on every run so a heartbeat advances even when the content
  # does not; state.as_of is when the feed content was generated. If both came from generated_at, a
  # healthy run that found nothing new would stop moving last_success and read as dead at 48 hours.
  STAMP_Z=$(printf '%s' "$STAMP" | sed 's/+00:00$/Z/')
  RUN_Z=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  if [ -d "$st_wt" ]; then
    mkdir -p "$st_wt/state/liveness"
    prev_json=null
    if [ -f "$st_wt/state/liveness/jobs-refresh.json" ]; then
      _p=$(jq -r '.last_success // empty' "$st_wt/state/liveness/jobs-refresh.json" 2>/dev/null || true)
      [ -n "$_p" ] && prev_json="\"$_p\""
    fi
    head_sha=$(git -C "$REPO" rev-parse HEAD)
    run_url_json=null; run_id_json=null
    if [ -n "${GITHUB_RUN_URL:-}" ]; then run_url_json="\"$GITHUB_RUN_URL\""; fi
    if [ -n "${GITHUB_RUN_ID:-}" ]; then run_id_json="\"$GITHUB_RUN_ID\""; fi
    cat > "$st_wt/state/liveness/jobs-refresh.json" <<JSON
{
 "cadence_minutes": 1440,
 "gates": true,
 "head_sha": "$head_sha",
 "job": "jobs-refresh",
 "last_success": "$RUN_Z",
 "previous_success": $prev_json,
 "run_id": $run_id_json,
 "run_url": $run_url_json,
 "stale_after_minutes": 2880,
 "state": {
  "as_of": "$STAMP_Z",
  "field": "generated_at",
  "file": "jobs/index.json",
  "previous_as_of": $prev_json,
  "stale_after_minutes": 2880
 },
 "workflow": "jobs-refresh (agent sandbox)"
}
JSON
    if [ -n "$(git -C "$st_wt" status --porcelain)" ]; then
      git -C "$st_wt" add state/liveness/jobs-refresh.json
      git -C "$st_wt" commit -q -m "liveness: jobs-refresh succeeded at $STAMP" && \
        git -C "$st_wt" push -q origin HEAD:main && echo "liveness: stamp written $STAMP" || \
        { echo "FAIL liveness stamp not pushed"; fail=1; }
    fi
  else
    echo "FAIL liveness stamp: no main worktree"; fail=1
  fi
fi

# Verify from the served file, never from the commit.
for u in https://apdullah111.github.io/nursegulf/jobs/manifest.json https://nursegulf.pages.dev/jobs/manifest.json; do
  got=$(curl -s -m 25 "$u" | jq -r '.generated_at // "unreadable"' 2>/dev/null)
  if [ "$got" = "$STAMP" ]; then echo "VERIFIED $u $got"; else echo "PENDING $u serves $got (pushed $STAMP)"; fi
done
exit $fail
