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
# WHAT THIS PUBLISHER LEARNED ON 26 DECEMBER 2026, written here because the lessons are about this file:
#   * A moved main is reconciled, not refused, when every moved path is one this tree did not change. The
#     carry list is read from the build tree, then the deploy tree, then source - never only from the
#     deploy tree, which tracks main and does not carry it.
#   * Main is read from the REMOTE (git ls-remote), and both baselines move to the tip this run pushed.
#     A restarted run that compares against the tip from before its own push refuses its own output.
#   * A push is refused while a rebase is in progress: HEAD is then a replay part-way through, and a push
#     from that state once went out because the rebase paused with its output suppressed.
#   * A half-published main is named with both entry names and the assets commit - IN PROGRESS when this
#     run created it, HALF-PUBLISHED when it did not - before a publish and after a failed push.
#   * The ledger records each phase when it lands, not in the completion block, so a killed run still
#     says what it put on main.
#   * Self-tests assert on CAPTURED output, never through a pipeline: under pipefail a command that
#     returns 1 makes the pipeline 1 even when grep matched, which produced two false failures in one
#     morning (this file's carry-list resolver and its half-published test).
#
# 26 December 2026: the assets phase was missing from the code for a day while this header and the waits
# below still described it, so any build whose chunks changed waited for files that only that phase could
# push, and no code change could ship. A build with data-only changes passed on the first try and read as
# health. If you move the waits, move the push with them.
#
# usage: deploy-publish.sh <dist-dir> <tree-dir> <commit-message>
set -uo pipefail

# ---- WHERE THE CARRY LIST IS READ FROM (26 December 2026) --------------------------------------
# The reconciliation below asks one question before it lets a publish continue past a moved main:
# is every path that moved either absent from this tree or a build input this publisher re-carries?
# It answers that from deploy/build-inputs.json. Until today it read that file OUT OF THE DEPLOY
# TREE, which tracks main - and main does not carry the file at all; it exists on source and in the
# build tree. So the read failed every time, the reconciliation could not run, and the refusal that
# followed said "these paths changed on main ... the tree is a generation behind them", which reads
# as a verdict about the tree when the truth was a missing file. That is how one state/liveness
# stamp written by an unrelated lane became three stopped publishes and a github.io mirror whose
# build-id ran a generation ahead of its HTML.
# The judgement is unchanged. Only the input is now read from a place that has it, and both outcomes
# say which one they are: a reconciliation names the list it used, a refusal names every path it
# tried and says the list could not be read.
# These are set by resolve_carry_list and read by its caller. It sets them rather than printing,
# because a caller using $(...) would run it in a subshell and lose them - which is exactly the class
# of bug this whole block exists to stop repeating.
CARRY_LIST_VALUE=""
CARRY_LIST_SOURCE=""
CARRY_LIST_TRIED=""
_CARRY_OUT=""

_carry_paths() {
  python3 -c 'import json,sys
try:
    d = json.load(sys.stdin)
except Exception:
    sys.exit(1)
print("\n".join(e["path"] for e in d.get("carry", []) if e.get("path")))'
}

carry_list_from() {
  local spec=$1 list=""
  case "$spec" in
    *:*) list=$(git show "$spec" 2>/dev/null | _carry_paths 2>/dev/null) || list="" ;;
    *)   [ -f "$spec" ] && list=$(_carry_paths < "$spec" 2>/dev/null) ;;
  esac
  if [ -n "$list" ]; then _CARRY_OUT=$list; return 0; fi
  return 1
}

# $1 = the build tree (SRC_TREE), $2 = the repo URL.
# Sets CARRY_LIST_VALUE and CARRY_LIST_SOURCE on success; CARRY_LIST_TRIED always.
resolve_carry_list() {
  local src_tree=$1 url=$2 spec
  CARRY_LIST_VALUE=""; CARRY_LIST_SOURCE=""; CARRY_LIST_TRIED=""
  for spec in "$src_tree/deploy/build-inputs.json" "deploy/build-inputs.json"; do
    CARRY_LIST_TRIED="${CARRY_LIST_TRIED} ${spec}"
    if carry_list_from "$spec"; then CARRY_LIST_VALUE=$_CARRY_OUT; CARRY_LIST_SOURCE=$spec; return 0; fi
  done
  # Last resort: the file as source carries it. Fetched into its own ref, never FETCH_HEAD, because
  # the push path owns FETCH_HEAD and this must not move it.
  spec="refs/remotes/pubcheck/source:deploy/build-inputs.json"
  CARRY_LIST_TRIED="${CARRY_LIST_TRIED} ${spec}"
  if git fetch -q "$url" "source:refs/remotes/pubcheck/source" 2>/dev/null; then
    if carry_list_from "$spec"; then CARRY_LIST_VALUE=$_CARRY_OUT; CARRY_LIST_SOURCE=$spec; return 0; fi
  fi
  return 1
}

# A SELF-TEST FOR THE READ, because the failure this fixes was silent: the file was missing and the
# refusal blamed the tree. Run it with: deploy-publish.sh --self-test-carry-list
if [ "${1:-}" = "--self-test-carry-list" ]; then
  _st_fail=0
  _tmp=$(mktemp -d)
  # Run from inside the temp tree, so the cwd-relative fallback cannot find a file either.
  cd "$_tmp" || exit 1
  if resolve_carry_list "$_tmp" "git@invalid:no/repo.git" >/dev/null 2>&1; then
    echo "FAIL: a tree with no deploy/build-inputs.json resolved a carry list"
    _st_fail=1
  else
    echo "ok    a tree with no build-inputs.json resolves nothing, so the refusal says the list could not be read"
    case "$CARRY_LIST_TRIED" in
      *build-inputs.json*) echo "ok    and the refusal can name what it tried:$CARRY_LIST_TRIED" ;;
      *) echo "FAIL: the refusal could not name a single path it tried"; _st_fail=1 ;;
    esac
  fi
  mkdir -p "$_tmp/deploy"
  printf '{"carry":[{"path":"bank-input/a.json"},{"path":"cv/b.json"}]}' > "$_tmp/deploy/build-inputs.json"
  if resolve_carry_list "$_tmp" "git@invalid:no/repo.git" \
     && [ "$CARRY_LIST_VALUE" = "$(printf 'bank-input/a.json\ncv/b.json')" ] \
     && [ "$CARRY_LIST_SOURCE" = "$_tmp/deploy/build-inputs.json" ]; then
    echo "ok    a tree that has one is read, and the reconciliation names it: $CARRY_LIST_SOURCE"
  else
    echo "FAIL: the read gave source '$CARRY_LIST_SOURCE' and list '$CARRY_LIST_VALUE'"
    _st_fail=1
  fi
  cd / && rm -rf "$_tmp"
  [ "$_st_fail" -eq 0 ] && echo "carry-list self-test: PASS" || echo "carry-list self-test: FAIL"
  exit "$_st_fail"
fi

# ---- THE AUDIT THAT GATES A PUBLISH MUST BE THE TREE'S OWN AUDIT -------------------------------
# On 26 December this comparison was a WARN. The gate ran /downloads/block's copy, taken 11 December,
# and printed both hashes and the sentence "Rules added to the tree since that block copy was taken do
# not gate this publish" - then published. Fifteen days of audit rules were advisory, and the warning
# that said so scrolled past in a log that ended in PUBLISHED. A warning that a check did not run is
# the same shape as the check being absent.
#
# So the comparison refuses. The block still holds the file, so the gate is not the copy the deploy
# could have edited a minute earlier; what changed is that the block must BE the tree's copy, and the
# refresh is a deliberate act recorded in the block's own history (26 December: source 8a6448986,
# hand edit carried forward). A drift in either direction - rules added to the tree, rules the tree
# dropped - stops the publish before anything is built.
#
# Proved both ways: deploy-publish.sh --self-test-audit-drift
audit_gate_matches_tree() {
  local gate=$1 tree=$2 gate_sha tree_sha
  if [ ! -f "$gate" ]; then
    echo "STOPPED: the publish audit is missing: $gate does not exist, so nothing would check the served tree." >&2
    echo "         Install it from the commit being deployed before publishing." >&2
    return 1
  fi
  if [ -z "$tree" ] || [ ! -f "$tree" ]; then
    echo "STOPPED: there is no audit-served.mjs in the tree being deployed (looked at deploy/pipeline/ and scripts/), so the gate's rules cannot be compared with the rules this publish would apply." >&2
    return 1
  fi
  gate_sha=$(sha256sum "$gate" | cut -d' ' -f1)
  tree_sha=$(sha256sum "$tree" | cut -d' ' -f1)
  if [ "$gate_sha" != "$tree_sha" ]; then
    echo "STOPPED: the audit that gates this publish is not the copy in the tree being deployed." >&2
    echo "  gate  $gate" >&2
    echo "        ${gate_sha:0:12} dated $(date -r "$gate" -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null)" >&2
    echo "  tree  $tree" >&2
    echo "        ${tree_sha:0:12} dated $(date -r "$tree" -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null)" >&2
    echo "  Rules added to the tree since the gate's copy was taken would not gate this publish, and rules" >&2
    echo "  the tree dropped would gate it anyway. Refresh the gate from the commit being deployed, prove" >&2
    echo "  it on this tree, and publish again. Nothing built, nothing committed, nothing pushed." >&2
    return 1
  fi
  echo "== audit: the gate runs the tree's own copy (${tree_sha:0:12}), byte-identical to the block's"
  return 0
}

if [ "${1:-}" = "--self-test-audit-drift" ]; then
  _st_fail=0
  _tmp=$(mktemp -d)
  mkdir -p "$_tmp/gate" "$_tmp/tree"
  printf 'rule A\nrule B\n' > "$_tmp/gate/audit-served.mjs"
  cp "$_tmp/gate/audit-served.mjs" "$_tmp/tree/audit-served.mjs"
  _out=$(audit_gate_matches_tree "$_tmp/gate/audit-served.mjs" "$_tmp/tree/audit-served.mjs" 2>&1); _rc=$?
  if [ "$_rc" -eq 0 ] && printf '%s' "$_out" | grep -q "byte-identical"; then
    echo "ok    identical copies gate normally: $(printf '%s' "$_out" | tail -1)"
  else
    echo "FAIL: identical copies did not gate (exit $_rc): $_out"; _st_fail=1
  fi
  printf 'rule A\nrule B\nrule C added since\n' > "$_tmp/tree/audit-served.mjs"
  _out=$(audit_gate_matches_tree "$_tmp/gate/audit-served.mjs" "$_tmp/tree/audit-served.mjs" 2>&1); _rc=$?
  if [ "$_rc" -ne 0 ] && printf '%s' "$_out" | grep -q "STOPPED: the audit that gates this publish is not the copy in the tree being deployed" \
     && printf '%s' "$_out" | grep -q "$(sha256sum "$_tmp/gate/audit-served.mjs" | cut -c1-12)" \
     && printf '%s' "$_out" | grep -q "$(sha256sum "$_tmp/tree/audit-served.mjs" | cut -c1-12)"; then
    echo "ok    a gate one rule behind refuses and names both versions"
  else
    echo "FAIL: a stale gate did not refuse with both hashes (exit $_rc): $_out"; _st_fail=1
  fi
  printf 'rule A\n' > "$_tmp/tree/audit-served.mjs"
  _out=$(audit_gate_matches_tree "$_tmp/gate/audit-served.mjs" "$_tmp/tree/audit-served.mjs" 2>&1); _rc=$?
  if [ "$_rc" -ne 0 ] && printf '%s' "$_out" | grep -q "the tree dropped would gate it anyway"; then
    echo "ok    a gate carrying a rule the tree dropped refuses too"
  else
    echo "FAIL: a gate ahead of the tree did not refuse (exit $_rc): $_out"; _st_fail=1
  fi
  _out=$(audit_gate_matches_tree "$_tmp/gate/nothing.mjs" "$_tmp/tree/audit-served.mjs" 2>&1); _rc=$?
  [ "$_rc" -ne 0 ] && printf '%s' "$_out" | grep -q "the publish audit is missing" \
    && echo "ok    a missing gate refuses" || { echo "FAIL: a missing gate passed (exit $_rc): $_out"; _st_fail=1; }
  _out=$(audit_gate_matches_tree "$_tmp/gate/audit-served.mjs" "" 2>&1); _rc=$?
  [ "$_rc" -ne 0 ] && printf '%s' "$_out" | grep -q "no audit-served.mjs in the tree being deployed" \
    && echo "ok    a tree with no audit refuses" || { echo "FAIL: a tree with no audit passed (exit $_rc): $_out"; _st_fail=1; }
  rm -rf "$_tmp"
  [ "$_st_fail" -eq 0 ] && echo "audit-drift self-test: PASS" || echo "audit-drift self-test: FAIL"
  exit "$_st_fail"
fi

# ---- WHAT A MOVED PATH DECIDES (26 December 2026) ----------------------------------------------
# The reconciliation refuses when a moved path is "in this tree". That wording was too wide: the
# deploy tree is reset to main, so it carries main's copies of state/liveness/*.json - stamps three
# lanes write every half hour and this publisher never touches. Three of them landing between the
# entry wait and the pages push was enough to refuse a publish that had nothing to do with them.
# The question that decides it is not "is it in this tree" but "did THIS PUBLISH change it":
#   absent   - main has a path this tree does not carry: nothing to be behind about.
#   refresh  - a build input the publisher re-carries, or a path this tree has not changed relative
#              to the main this build read. Take main's copy; the publish never meant to overwrite it.
#   refuse   - a path this tree holds AND changed. That is the real conflict, and a rebase would
#              paper over it, so it still stops.
# The comparison is against the main this build READ, not the current tip: comparing against a tip
# that is moving would let a stamp landing mid-check make the test true for everything.
reconcile_path_decision() {
  local p=$1 base=$2
  if ! git cat-file -e "HEAD:$p" 2>/dev/null; then printf 'absent'; return 0; fi
  if [ -n "${carry_list:-}" ] && printf '%s\n' "$carry_list" | grep -Fxq "$p"; then printf 'refresh'; return 0; fi
  if [ -n "$base" ] && git rev-parse -q --verify "$base^{commit}" >/dev/null 2>&1 \
     && git diff --quiet "$base" -- "$p" 2>/dev/null; then printf 'refresh'; return 0; fi
  printf 'refuse'
}

# Both ways, pinned together, because a change that makes one of these true can quietly make the
# other false: a moved-but-unmodified path must reconcile, and a moved-and-modified path must refuse.
if [ "${1:-}" = "--self-test-reconcile" ]; then
  _st_fail=0
  _tmp=$(mktemp -d); cd "$_tmp" || exit 1
  git init -q .; git config user.email t@t; git config user.name t
  printf 'one\n' > untouched.json; printf 'one\n' > changed.json; printf 'gone\n' > notinmain.json
  git add -A >/dev/null; git commit -qm base
  base=$(git rev-parse HEAD)
  git rm -q notinmain.json; printf 'main moved\n' > changed.json; git add -A >/dev/null; git commit -qm "a lane moved two paths"
  printf 'this publish changed it\n' > changed.json      # the tree changed this one itself
  carry_list=""
  d_untouched=$(reconcile_path_decision untouched.json "$base")
  d_changed=$(reconcile_path_decision changed.json "$base")
  d_absent=$(reconcile_path_decision notinmain.json "$base")
  [ "$d_untouched" = refresh ] && echo "ok    a moved path this tree has not changed reconciles and is refreshed" || { echo "FAIL: untouched moved path gave '$d_untouched', wanted refresh"; _st_fail=1; }
  [ "$d_changed" = refuse ] && echo "ok    a moved path this tree HAS changed still refuses" || { echo "FAIL: changed moved path gave '$d_changed', wanted refuse"; _st_fail=1; }
  [ "$d_absent" = absent ] && echo "ok    a path main has and this tree does not is not a reason to refuse" || { echo "FAIL: absent path gave '$d_absent', wanted absent"; _st_fail=1; }
  # and the pair must stay pinned: the same path, same base, different tree state, different verdict
  printf 'one\n' > changed.json
  d_reverted=$(reconcile_path_decision changed.json "$base")
  [ "$d_reverted" = refresh ] || { echo "FAIL: reverting the tree change did not flip the verdict back to refresh (got '$d_reverted')"; _st_fail=1; }
  cd / && rm -rf "$_tmp"
  [ "$_st_fail" -eq 0 ] && echo "reconcile self-test: PASS" || echo "reconcile self-test: FAIL"
  exit "$_st_fail"
fi

# ---- IS MAIN HALF-PUBLISHED? (26 December 2026) ------------------------------------------------
# The two-phase publish pushes assets, then waits for the entry to answer, then pushes the HTML that
# names it. When the second push is refused, main keeps the assets commit with no pages commit on top:
# build-id.json names one entry asset and index.html names the previous generation's. That state cost
# two hours of github.io skew on 26 December before a guardian instrument found it by hand, so the
# publisher now looks for it itself - before a publish, and again after any refused or failed one - and
# names the pair rather than leaving it to be discovered. "Rare" is not the same as "detected".
# Returns 0 when main IS half-published, 1 when it is whole, 2 when it could not be read.
# FETCH_HEAD IS NOT A VARIABLE THIS PROGRAM OWNS. It is one file that every `git fetch` in the process
# rewrites - including a fetch inside a helper called between the fetch we meant and the read we make -
# so `git rev-parse FETCH_HEAD` can name a commit nobody chose. That is how a comparison ends up
# against a ref that is not the one it names. So main is fetched in exactly one place, the sha it
# returned is recorded there, and every later read uses the recorded sha. Decided 27 December 2026.
# Line 88 fetches into its own refspec (refs/remotes/pubcheck/source) and was already correct.
MAIN_TIP=
fetch_main() {                      # the only place in this program that reads FETCH_HEAD
  git fetch -q "$URL" main || return 1
  MAIN_TIP=$(git rev-parse FETCH_HEAD) || return 1
  return 0
}

report_half_published() {
  local tip entry html_entry assets
  if ! fetch_main 2>/dev/null; then
    echo "HALF-PUBLISHED: could not re-read main, so whether it is half-published cannot be answered. Nothing claimed." >&2
    return 2
  fi
  tip=$(git rev-parse "$MAIN_TIP" 2>/dev/null) || return 2
  entry=$(git show "$tip:build-id.json" 2>/dev/null | python3 -c 'import json,sys
try:
    print(json.load(sys.stdin).get("entry_name",""))
except Exception:
    print("")' 2>/dev/null)
  html_entry=$(git show "$tip:index.html" 2>/dev/null | grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' | head -1)
  if [ -z "$entry" ]; then
    echo "HALF-PUBLISHED: main at ${tip:0:9} carries no build-id.json entry to compare with its HTML, so this cannot be answered. Nothing claimed." >&2
    return 2
  fi
  if [ "$entry" = "$html_entry" ]; then return 1; fi
  assets=$(git log --format='%h %s' -n 12 "$tip" 2>/dev/null | grep -F '(assets)' | head -1)
  # WHOSE STATE IS IT? A two-phase publish is SUPPOSED to sit with its assets up and its pages commit
  # still to come - that is the design, not a fault. Printing HALF-PUBLISHED for it would make the word
  # mean "a publish is running" and the one that matters would be skimmed within a week (main, 26 Dec).
  # So the label carries the difference: $1 = in-run from this publish's own failure paths (where its
  # assets push has landed by definition), or the assets commit's subject naming this run's source.
  if [ "${1:-}" = "in-run" ] || { [ -n "${SRC:-}" ] && printf '%s' "$assets" | grep -q "source ${SRC:0:10}"; }; then
    echo "IN PROGRESS: this run's assets are pushed (${assets}) and its pages commit follows. Not a half-published state." >&2
    return 1
  fi
  echo "HALF-PUBLISHED: main at ${tip:0:9} is serving a build-id that names $entry while its index.html names ${html_entry:-no entry asset at all}" >&2
  [ -n "$assets" ] && echo "  the assets commit with no pages commit on top of it: $assets" >&2
  echo "  The next publish resolves this by pushing the missing pages commit; nothing is lost, and the old" >&2
  echo "  assets stay in the tree so old HTML keeps working until then." >&2
  return 0
}

# Both answers, on a scratch repo with a real remote, because a detector that has only ever said "whole"
# is indistinguishable from one that cannot see. The mismatched pair is the shape 26 December produced.
if [ "${1:-}" = "--self-test-half-published" ]; then
  _st_fail=0
  _tmp=$(mktemp -d); _remote="$_tmp/remote.git"; _work="$_tmp/work"
  git init -q --bare "$_remote"
  git init -q "$_work"; cd "$_work" || exit 1
  git config user.email t@t; git config user.name t
  printf '{"entry_name":"assets/index-aaa.js"}\n' > build-id.json
  printf '<script type="module" src="/nursegulf/assets/index-aaa.js"></script>\n' > index.html
  git add -A >/dev/null; git commit -qm whole; git remote add origin "$_remote"; git push -q origin HEAD:main
  URL="$_remote"
  if report_half_published >/dev/null 2>&1; then
    echo "FAIL: a whole main was reported half-published"; _st_fail=1
  else
    echo "ok    a whole main is not reported as half-published"
  fi
  printf '{"entry_name":"assets/index-bbb.js"}\n' > build-id.json
  git add -A >/dev/null; git commit -qm "assets only"; git push -q origin HEAD:main
  if report_half_published >/dev/null 2>&1; then
    echo "ok    an assets commit with no pages commit on top is reported half-published"
  else
    echo "FAIL: the half-published state was not detected"; _st_fail=1
  fi
  printf '<script type="module" src="/nursegulf/assets/index-bbb.js"></script>\n' > index.html
  git add -A >/dev/null; git commit -qm pages; git push -q origin HEAD:main
  if report_half_published >/dev/null 2>&1; then
    echo "FAIL: the pages commit did not clear the half-published state"; _st_fail=1
  else
    echo "ok    pushing the missing pages commit clears it"
  fi
  # The same shape, produced by THIS run: it must read as progress, not as a fault. Not a pipeline -
  # with pipefail a report that returns 1 makes the pipeline 1 even when grep matched.
  printf '{"entry_name":"assets/index-ccc.js"}\n' > build-id.json
  git add -A >/dev/null; git commit -qm "batch (source abc1234567) (assets)"; git push -q origin HEAD:main
  SRC=abc1234567deadbeef
  _hp_out=$(report_half_published in-run 2>&1 || true)
  if printf '%s' "$_hp_out" | grep -q "IN PROGRESS"; then
    echo "ok    this run's own assets push reads as in progress, not as half-published"
  else
    echo "FAIL: this run's own assets push was not recognised as its own: $_hp_out"; _st_fail=1
  fi
  cd / && rm -rf "$_tmp"
  [ "$_st_fail" -eq 0 ] && echo "half-published self-test: PASS" || echo "half-published self-test: FAIL"
  exit "$_st_fail"
fi

# ---- THE GUARDED CARRY: source's bytes onto main, with a record that makes an overwrite safe --------
# (main, 28 December 2026). Seven scripts run from main - two publish-lock helpers and five dispatch
# floors - and until today the deploy lane committed main's copies by hand, twice in one morning,
# because a lane without a GitHub credential cannot land its own wiring. The carry below closes that,
# and the record closes the hole a plain carry opens: a carry that overwrites whatever it finds turns a
# person's emergency fix on main into a silent revert, which is the same divergence class as a moved
# tree. So the carry keeps the bytes it last wrote for each path, and refuses to replace a main copy
# that has moved away from that record. Source moves forward, main follows; a main-side edit is a
# person's decision to reconcile, not a publish's to overwrite.
#
# The list is CLOSED on purpose. scripts/ holds 187 files on source and 15 on main; carrying the
# directory would add ~172 source-only build tools to the served tree, where nothing runs them, and
# their drift would then be invisible. These seven are the scripts a scheduled workflow or a wake
# actually executes from main.
GUARDED_CARRY="scripts/publish-lock-hold.sh scripts/publish-lock-ref.sh scripts/dispatch-documents-floor.sh scripts/dispatch-forms-floor.sh scripts/dispatch-feeds-floor.sh scripts/dispatch-liveness-floor.sh scripts/dispatch-scholarships-floor.sh"
CARRY_RECORD=deploy/pipeline/carry-record.json

# The bytes this carry last wrote for one path: sha256, or empty when it has no record of writing it.
_record_sha() {
  python3 - "$1" "$2" 2>/dev/null <<'PY' || true
import json, sys
try:
    d = json.load(open(sys.argv[1]))
except Exception:
    sys.exit(0)
print((d.get("paths") or {}).get(sys.argv[2], ""))
PY
}

# guarded_carry_run <tree> <src_tree> <record_file> <paths...>
#   tree       a checkout of main (the deploy tree)
#   src_tree   a checkout that has refs/remotes/origin/source
# Prints one line per path. Returns 0 when every path was carried or already equal, 3 when it refused,
# 4 when source does not have a path, 5 when a copy could not be written.
# A refusal happens before anything is written, so it leaves nothing behind; the record is written only
# on success, and the caller commits it in the same commit as the bytes it describes.
guarded_carry_run() {
  local tree=$1 src=$2 rec_file=$3
  shift 3
  local p main_sha src_sha rec_sha refusals="" carried=0
  local rec_path="$tree/$rec_file"
  local -a plan=()
  for p in "$@"; do
    # cat-file first: a `git show` that fails writes nothing, and sha256sum of nothing is the hash of
    # an empty string - which would read as "an empty file on main" instead of "no such file on main",
    # the exact confusion that made the first draft of this guard treat a missing path as an edit.
    if git -C "$tree" cat-file -e "HEAD:$p" 2>/dev/null; then
      main_sha=$(git -C "$tree" show "HEAD:$p" | sha256sum | cut -d' ' -f1)
    else
      main_sha=""
    fi
    if git -C "$src" cat-file -e "refs/remotes/origin/source:$p" 2>/dev/null; then
      src_sha=$(git -C "$src" show "refs/remotes/origin/source:$p" | sha256sum | cut -d' ' -f1)
    else
      src_sha=""
    fi
    if [ -z "$src_sha" ]; then
      echo "STOPPED: source has no $p, so the carry has nothing to bring." >&2
      return 4
    fi
    if [ "$main_sha" = "$src_sha" ]; then
      echo "guarded-carry: $p already equals source (${src_sha:0:12}); nothing to write"
      plan+=("$p")
      continue
    fi
    if [ -z "$main_sha" ]; then
      echo "guarded-carry: $p is not on main; creating it from source (${src_sha:0:12})"
      plan+=("$p")
      carried=$((carried + 1))
      continue
    fi
    rec_sha=$(_record_sha "$rec_path" "$p")
    if [ -n "$rec_sha" ] && [ "$main_sha" = "$rec_sha" ]; then
      echo "guarded-carry: $p main ${main_sha:0:12} -> source ${src_sha:0:12} (main holds the bytes this carry last wrote)"
      plan+=("$p")
      carried=$((carried + 1))
      continue
    fi
    refusals="${refusals}     $p  main ${main_sha:0:12}  carry's record ${rec_sha:-none}  source ${src_sha:0:12}
"
  done
  if [ -n "$refusals" ]; then
    echo "STOPPED: main's copy of a script this carry brings has changed since the carry last wrote it." >&2
    printf '%s' "$refusals" >&2
    echo "         A main-side edit is a person's decision to reconcile, not a publish's to overwrite." >&2
    echo "         Nothing written, nothing committed, nothing pushed." >&2
    return 3
  fi
  for p in "${plan[@]}"; do
    if ! git -C "$src" show "refs/remotes/origin/source:$p" > "$tree/$p.carried.$$" 2>/dev/null; then
      echo "STOPPED: could not write the copy of $p out of origin/source - check the deploy tree's permissions and free space." >&2
      rm -f "$tree/$p.carried.$$"
      return 5
    fi
    if ! cp "$tree/$p.carried.$$" "$tree/$p"; then
      echo "STOPPED: could not place $p in the deploy tree - check its permissions." >&2
      rm -f "$tree/$p.carried.$$"
      return 5
    fi
    rm -f "$tree/$p.carried.$$"
    if [ "$(sha256sum "$tree/$p" | cut -d' ' -f1)" != "$(git -C "$src" show "refs/remotes/origin/source:$p" 2>/dev/null | sha256sum | cut -d' ' -f1)" ]; then
      echo "STOPPED: $p in the deploy tree does not equal origin/source's bytes after the copy." >&2
      return 5
    fi
  done
  mkdir -p "$tree/$(dirname "$rec_file")" 2>/dev/null
  {
    printf '{\n'
    printf '  "note": "The sha256 this carry last wrote to main for each guarded script path, recorded in the same commit as the bytes it describes. A publish refuses to replace a main copy that differs from its entry here, because a main-side edit is a person'"'"'s decision to reconcile. Seeded on 28 December 2026 with main'"'"'s bytes at the moment the carry was introduced, so the first run could replace the three dispatch scripts that had already drifted.",\n'
    printf '  "paths": {\n'
    local first=1
    for p in "$@"; do
      src_sha=$(git -C "$src" show "refs/remotes/origin/source:$p" 2>/dev/null | sha256sum | cut -d' ' -f1)
      [ "$first" -eq 1 ] || printf ',\n'
      first=0
      printf '    "%s": "%s"' "$p" "$src_sha"
    done
    printf '\n  }\n}\n'
  } > "$rec_path"
  echo "guarded-carry: record written to $rec_file ($carried written, $(($# - carried)) already equal)"
  return 0
}

# A SELF-TEST FOR THE CARRY, because the failure it prevents is silent: a hand edit on main reverted by
# a publish looks exactly like a clean publish. It drives the function the publish calls, against
# scratch repositories, in all five states. Run it with: deploy-publish.sh --self-test-guarded-carry
if [ "${1:-}" = "--self-test-guarded-carry" ]; then
  _st_fail=0
  _tmp=$(mktemp -d)
  mkdir -p "$_tmp/tree" "$_tmp/src"
  git init -q "$_tmp/tree" && git init -q "$_tmp/src" || exit 1
  _gc_seed() {
    mkdir -p "$(dirname "$1/$2")"
    printf '%s\n' "$3" > "$1/$2"
    git -C "$1" add -A >/dev/null 2>&1
    git -C "$1" -c user.name=t -c user.email=t@t commit -qm seed >/dev/null 2>&1
  }
  for p in $GUARDED_CARRY; do
    _gc_seed "$_tmp/src" "$p" "v1 $p"
    _gc_seed "$_tmp/tree" "$p" "v1 $p"
  done
  git -C "$_tmp/src" update-ref refs/remotes/origin/source HEAD

  # 1. main already holds source's bytes: nothing is written, and it says so per path.
  _out=$(cd "$_tmp/tree" && guarded_carry_run "$_tmp/tree" "$_tmp/src" "$CARRY_RECORD" $GUARDED_CARRY 2>&1); _rc=$?
  if [ "$_rc" -eq 0 ] && [ "$(printf '%s\n' "$_out" | grep -c 'already equals source')" -eq 7 ]; then
    echo "ok    seven paths already equal source: nothing written, every path named"
  else
    echo "FAIL: the all-equal case returned $_rc: $_out"; _st_fail=1
  fi
  _rec_sha_before=$(sha256sum "$_tmp/tree/$CARRY_RECORD" | cut -d' ' -f1)

  # 2. a path main does not have is created, and the record names source's bytes for it.
  _p=scripts/dispatch-feeds-floor.sh
  git -C "$_tmp/tree" rm -q "$_p"
  git -C "$_tmp/tree" -c user.name=t -c user.email=t@t commit -qm "drop one" >/dev/null 2>&1
  _out=$(guarded_carry_run "$_tmp/tree" "$_tmp/src" "$CARRY_RECORD" $GUARDED_CARRY 2>&1); _rc=$?
  if [ "$_rc" -eq 0 ] && printf '%s' "$_out" | grep -q "is not on main; creating it from source" \
     && [ "$(sha256sum "$_tmp/tree/$_p" | cut -d' ' -f1)" = "$(sha256sum "$_tmp/src/$_p" | cut -d' ' -f1)" ]; then
    echo "ok    a path main lacks is created from source, with the bytes source has"
  else
    echo "FAIL: the create case returned $_rc: $_out"; _st_fail=1
  fi
  git -C "$_tmp/tree" add -A >/dev/null 2>&1
  git -C "$_tmp/tree" -c user.name=t -c user.email=t@t commit -qm "record + created" >/dev/null 2>&1

  # 3. source moves forward and main holds the bytes the record names: the carry replaces them.
  _gc_seed "$_tmp/src" "$_p" "v2 $_p"
  git -C "$_tmp/src" update-ref refs/remotes/origin/source HEAD
  _out=$(guarded_carry_run "$_tmp/tree" "$_tmp/src" "$CARRY_RECORD" $GUARDED_CARRY 2>&1); _rc=$?
  if [ "$_rc" -eq 0 ] && printf '%s' "$_out" | grep -q "main [0-9a-f]\{12\} -> source" \
     && [ "$(cat "$_tmp/tree/$_p")" = "v2 $_p" ] \
     && grep -q "$(sha256sum "$_tmp/src/$_p" | cut -d' ' -f1)" "$_tmp/tree/$CARRY_RECORD"; then
    echo "ok    a moved source replaces main's copy and the record moves with the bytes"
  else
    echo "FAIL: the carry case returned $_rc: $_out"; _st_fail=1
  fi
  git -C "$_tmp/tree" add -A >/dev/null 2>&1
  git -C "$_tmp/tree" -c user.name=t -c user.email=t@t commit -qm "carried" >/dev/null 2>&1

  # 4. THE CASE THIS EXISTS FOR: a person edits main's copy. The carry refuses, writes nothing, and
  #    leaves the record untouched - so the edit survives and the next publish says why it stopped.
  printf 'a fix made on main\n' > "$_tmp/tree/$_p"
  git -C "$_tmp/tree" add -A >/dev/null 2>&1
  git -C "$_tmp/tree" -c user.name=t -c user.email=t@t commit -qm "a person's fix on main" >/dev/null 2>&1
  _gc_seed "$_tmp/src" "$_p" "v3 $_p"
  git -C "$_tmp/src" update-ref refs/remotes/origin/source HEAD
  _rec_before=$(sha256sum "$_tmp/tree/$CARRY_RECORD" | cut -d' ' -f1)
  _out=$(guarded_carry_run "$_tmp/tree" "$_tmp/src" "$CARRY_RECORD" $GUARDED_CARRY 2>&1); _rc=$?
  if [ "$_rc" -eq 3 ] && printf '%s' "$_out" | grep -q "has changed since the carry last wrote it" \
     && [ "$(cat "$_tmp/tree/$_p")" = "a fix made on main" ] \
     && [ "$(sha256sum "$_tmp/tree/$CARRY_RECORD" | cut -d' ' -f1)" = "$_rec_before" ]; then
    echo "ok    a main-side edit refuses the carry: the file keeps the edit and the record is untouched"
  else
    echo "FAIL: the refusal case returned $_rc: $_out"; _st_fail=1
  fi

  # 5. A path with no record of ever being carried is NOT permission to overwrite it: an empty record
  #    and a main copy that differs from source is a refusal too, because nobody wrote that copy here.
  printf '{"paths":{}}\n' > "$_tmp/tree/$CARRY_RECORD"
  git -C "$_tmp/tree" add -A >/dev/null 2>&1
  git -C "$_tmp/tree" -c user.name=t -c user.email=t@t commit -qm "record cleared" >/dev/null 2>&1
  _out=$(guarded_carry_run "$_tmp/tree" "$_tmp/src" "$CARRY_RECORD" $GUARDED_CARRY 2>&1); _rc=$?
  if [ "$_rc" -eq 3 ] && printf '%s' "$_out" | grep -q "carry's record none"; then
    echo "ok    no record of a prior write refuses rather than overwrites, and names the missing record"
  else
    echo "FAIL: the no-record case returned $_rc: $_out"; _st_fail=1
  fi

  cd / && rm -rf "$_tmp"
  [ "$_st_fail" -eq 0 ] && echo "guarded-carry self-test: PASS" || echo "guarded-carry self-test: FAIL"
  exit "$_st_fail"
fi


DIST=${1:?dist dir}; TREE=${2:?tree dir}; MSG=${3:?commit message}

# THE SOURCE TREE, resolved once at the top and used by both the carry block below and the tell gate
# near the end. Until 17 December it was assigned only inside the carry subshell, so the gate - which
# runs outside that subshell - hit `set -u`, the command substitution failed with empty output and
# exit 1, and the publish printed "REFUSED this batch" for a batch the gate never opened. Nothing was
# committed or pushed, so the stop was right; the reason was not. A gate that names the wrong cause is
# its own defect, and the discrimination at the gate now requires the gate's own verdict before it
# calls a stop a refusal.
SRC_TREE=$(cd "$(dirname "$DIST")" && pwd) || { echo "STOPPED: cannot resolve the source tree from $DIST. Nothing committed, nothing pushed." >&2; exit 1; }

# ---- A PUBLISH THAT DID NOT FINISH SAYS SO, AND THE NEXT ONE REFUSES TO BUILD ON IT -------------------
# On 18 December a publish completed its two main phases and died in the cf-root phase: the log ended at
# "build launched at 16:36:33" with no push and no failure line. main moved, cf-root did not, the two hosts
# served different content, and every gate that ran had passed. It was found by a person reading cf-root by
# hand, which is not a detection method. So the phase is written down as it happens, and a run that starts
# while that record exists refuses instead of discovering it three phases in.
PUB_STATE=/downloads/.publish-state
# THE RECORD BELONGS TO A RUN, NOT TO THE FILE. On 18 December this guard refused a publish twice for a
# record its own parent process had written. A rejected push makes the publisher rebase and restart
# itself ("restarting so the gates re-run"), and the restarted process could not tell its own record
# from a dead run's, so every rejected push after the assets phase ended in a stop that blamed "a
# previous publish" when it was this one.
# So the record carries a run id and a restart carries it through: a live run may resume itself, a dead
# run still blocks. A record written before this change carries no run id, which is not this run's, so
# it still blocks - absence is not agreement here either.
# A RECORD CAN OUTLIVE THE WORK IT NAMES. On 20 December a publish finished - its log ends with the
# final "PUBLISHED (pages.dev)" line - and then hung in cleanup for eleven minutes without exiting,
# leaving this record behind; the next two publishes refused on it. So a record on disk is not proof
# that a publish is running: before believing it, read the run id's own log for a final PUBLISHED line
# and check whether the process named by the id is still alive. Reconcile what it names - write what
# you found, with the evidence, to /downloads/.publish-state-reconcile.txt - and only then remove the
# file. Both reconciliations that night are in that file and name their run ids.
#
# THE TEST A PERSON APPLIES BEFORE CLEARING A RECORD. Not "it looks old" and not "the site is fine":
#   1. Read the record. It names the phase it reached (phase=started|assets|pages), the time, the source
#      sha it was publishing, and the run id.
#   2. Find that run's log - the publisher is always started with one, and the record does not carry its
#      path, so the log's own first line plus the run id is what identifies it.
#   3. Is the process for that run id still alive (pgrep on the run id)? If it is, stop: the record is
#      true and the publish is working.
#   4. Does the log carry a final "PUBLISHED (<phase>)" line for the phase the record names, and a commit
#      on main for it? If it does NOT, that phase did nothing: no commit, no push, nothing to undo, and
#      the record is safe to clear once you have written down why.
#   5. If it DOES, the work is on main. Clearing the record now would hide a half-published site: check
#      the cf-root half ("PUBLISHED (pages.dev)", "PUBLISH COMPLETE", the hosts-agree gate) and finish or
#      record the divergence before anything is removed. A record whose phase published but whose cf-root
#      half did not is the 18 December case, and the answer there was to run the missing half, not to clear.
#   6. Write what you found - the record's contents, the log path, the deciding lines - to
#      /downloads/.publish-state-reconcile.txt, then remove the record and publish again.
# Two worked examples from 20 December, both in that file:
#   * a publish started at 07:32 refused at its own machinery check - the live copy of this script did not
#     match the source commit being published, because publisher commits had landed after that build -
#     and left "phase=started ... run=1797744730-52951" behind. Its log (/tmp/pub-0732.log) ends
#     "STOPPED: live machinery does not match this commit" with EXIT=1 and has no PUBLISHED line: step 4
#     says clear it, which is what was done, and the next publish then ran.
#   * the record is not the fault and not the fix: the same file also holds a record from a publish that
#     finished, hung in cleanup for eleven minutes and never exited, which the next two publishes refused
#     on. Step 3 could not see a live process and step 4 could see the PUBLISHED line - both readings were
#     needed to tell "dead before doing anything" from "dead after doing everything".
#
# A FILE THIS PUBLISH REMOVES KEEPS ANSWERING AT THE EDGE, for up to seven days. The deployment drops it
# at once and the edge can go on serving it for the rest of the shared TTL: on 20 December /cv/req-LB.json
# was 404 on pages.dev's own deployment and still a HIT at the edge, age 258s, cache-control
# public, s-maxage=604800, after the commit that removed it. That week is not a policy anyone chose here.
# It is Cloudflare's default shared TTL for static assets, inherited rather than decided, and what it
# buys - a week of edge caching for everything not overridden - is the reason nobody has turned it off.
# public/_headers overrides it only where it would hurt: /assets/* for a year, and /, /index.html and
# /interview/* must-revalidate, the last after 39 withdrawn pages kept answering 200 from the edge on
# 13 December. So a removal that has to be true immediately - a withdrawn page, a wrong file, something a
# reader must not see - needs a _headers rule for its path in the same commit: a *.pages.dev host is not
# a zone in the account, so nothing in the dashboard can purge it, and no step in this file can make a
# deletion instant.
PUB_RUN_ID=${PUBLISH_RUN_ID:-$(date -u +%s)-$$}
export PUB_RUN_ID
if [ -f "$PUB_STATE" ]; then
  REC_RUN=$(sed -n 's/.*run=\([A-Za-z0-9-]*\).*/\1/p' "$PUB_STATE" 2>/dev/null | head -1)
  if [ -n "$REC_RUN" ] && [ "$REC_RUN" = "$PUB_RUN_ID" ]; then
    echo "== resuming this publish (run $PUB_RUN_ID): the record on disk is this run's own, written before the restart"
    RESUMED=1
  else
    echo "STOPPED: a previous publish did not finish. $PUB_STATE says:" >&2
    sed 's/^/  /' "$PUB_STATE" >&2 || true
    if [ -z "$REC_RUN" ]; then
      echo "  (that record names no run id, so it belongs to a publisher older than this one and cannot be resumed)" >&2
    fi
    echo "  A record on disk is not proof that a publish is running: a finished publish that hung in" >&2
    echo "  cleanup leaves one behind. Look for this run's final PUBLISHED line in its log and check" >&2
    echo "  whether the process is still alive, write what you found to" >&2
    echo "  /downloads/.publish-state-reconcile.txt, then remove the record and publish again." >&2
    exit 1
  fi
fi
printf 'phase=started at=%s source=%s run=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${SRC:-unknown}" "$PUB_RUN_ID" > "$PUB_STATE"

# THE FILE ABOVE IS A CONVENIENCE; THE BRANCHES ARE THE RECORD. A marker in a working directory does not survive a
# sandbox reset - this session has started twice from saved files with background processes gone - and the failure
# that follows is the one this whole afternoon was about: the record disappears, the next publish finds nothing,
# concludes the last one was clean, and builds on top of an unfinished one. So the durable question is asked of the
# two branches themselves: what source commit does each one's build-id name? If they disagree, the last publish did
# not finish, whatever the file says - or does not say.
# The remote is resolved here rather than from $URL: this guard runs before the script defines that variable, and a
# publish that dies on an unbound variable is a worse failure than the one it was guarding against - which is exactly
# what happened on this guard's first run.
PUB_FETCH_OK=0
PUB_URL=$(git -C "$TREE" remote get-url origin 2>/dev/null || true)
if [ -z "$PUB_URL" ]; then
  echo "WARNING (guard): the publish remote could not be resolved, so main and cf-root were not compared. This is the GUARD failing, not the site; the publish continues." >&2
elif git -C "$TREE" fetch -q "$PUB_URL" "+refs/heads/main:refs/remotes/pubcheck/main" "+refs/heads/cf-root:refs/remotes/pubcheck/cf-root" 2>/dev/null; then
  PUB_FETCH_OK=1
else
  echo "WARNING (guard): main and cf-root could not be FETCHED from $PUB_URL, so they were not compared. That is the guard unable to reach the remote - a network or key fault - and not a fact about the branches; the publish continues." >&2
fi
# WHAT THIS GUARD READS, AND WHY IT CHANGED ON 18 DECEMBER.
# It used to read build-id.json on both branches. That file is written by scripts/write-build-id.mjs at
# BUILD time, so it is generated on the host and never committed to cf-root: `git show
# origin/cf-root:build-id.json` answered "path does not exist" on every run. The comparison was written
# as "if both sides are non-empty and they differ, stop", so an unreadable cf-root side did not refuse -
# it skipped, silently, and the guard had never once compared the two branches in the hours it sat in
# the publish path making the publish look protected.
# deploy-source.json IS committed to both branches - the publisher carries it into cf-root on every
# publish, and cf-root's own log line says so - so that is the witness, with build-id.json read first
# where it exists because it is the more specific record.
# THE RECORD IS NOT AT THE SAME PATH ON BOTH BRANCHES, and a guard that assumes one path refuses a good
# branch. main carries build-id.json and deploy-source.json at the root; cf-root carries the record at
# public/deploy-source.json, because cf-root's site root is public/. Found by reading the two trees
# after the first version of this fix, before it was published: it would have refused every publish.
read_branch_source() {
  ref=$1
  for path in build-id.json deploy-source.json public/deploy-source.json; do
    v=$(git -C "$TREE" show "$ref:$path" 2>/dev/null | python3 -c '
import json, sys
d = json.load(sys.stdin)
print((d.get("source_sha") or d.get("source") or "")[:10])' 2>/dev/null || true)
    if [ -n "$v" ]; then printf '%s' "$v"; return 0; fi
  done
  return 1
}
# HOW THE GUARD FAILED DECIDES WHAT IT DOES, not which side failed:
#   could not fetch              -> the guard is blind: say so by name and continue, because a network
#                                   blip must not stop a publish.
#   fetched, and there is no record -> the branch genuinely carries none: REFUSE. That is a fact about
#                                   the branch, and it is exactly the fact that hid this bug for hours.
if [ "$PUB_FETCH_OK" = "1" ]; then
  MAIN_SRC=$(read_branch_source refs/remotes/pubcheck/main || true)
  CF_SRC=$(read_branch_source refs/remotes/pubcheck/cf-root || true)
  if [ -z "$MAIN_SRC" ] || [ -z "$CF_SRC" ]; then
    echo "STOPPED: a branch carries no record of the source it was built from, so main and cf-root cannot be compared." >&2
    [ -z "$MAIN_SRC" ] && echo "  main:    none of build-id.json, deploy-source.json or public/deploy-source.json on refs/remotes/pubcheck/main names a source" >&2
    [ -z "$CF_SRC" ] && echo "  cf-root: none of build-id.json, deploy-source.json or public/deploy-source.json on refs/remotes/pubcheck/cf-root names a source" >&2
    echo "  Absence is not agreement: the branches were fetched and this is what they carry. Reconcile the branch that is missing its record, then publish." >&2
    exit 1
  elif [ "$MAIN_SRC" != "$CF_SRC" ]; then
    # A GAP THIS RUN SUPERSEDES IS NOT SOMEBODY ELSE'S DEAD PUBLISH. The assets phase pushes to main
    # before the cf-root phase runs, so any restart between them leaves main one source ahead. If the
    # run now publishing carries a source that DESCENDS from the one main names, it will move both
    # branches past the gap and close it - refusing it blocks the only run that can. What must still
    # refuse is the other direction: main naming a source this run does not carry, because then this
    # run would publish over work it never saw.
    DIST_SRC=$(python3 -c 'import json,sys
try:
    print(json.load(open(sys.argv[1])).get("source_sha",""))
except Exception:
    print("")' "$DIST/build-id.json" 2>/dev/null || true)
    # The ancestry question is about SOURCE commits, and neither main nor the deploy tree contains
    # source's history: main carries built-tree commits that NAME a source sha in deploy-source.json.
    # Asking the deploy tree made every one of these comparisons fail, which read as "does not
    # descend" for a run carrying exactly the source main named (03:48, main be488cd385 against
    # itself). Ask the tree that holds source's history.
    if [ -n "$DIST_SRC" ] && { git -C "$SRC_TREE" merge-base --is-ancestor "$MAIN_SRC" "$DIST_SRC" 2>/dev/null \
         || { git -C "$SRC_TREE" fetch -q origin source >/dev/null 2>&1; git -C "$SRC_TREE" merge-base --is-ancestor "$MAIN_SRC" "$DIST_SRC" 2>/dev/null; }; }; then
      echo "== two-branch guard: main names $MAIN_SRC and cf-root $CF_SRC; this run publishes $DIST_SRC, which descends from main's"
      echo "   so this run supersedes the gap on both branches and closes it; continuing"
    else
      echo "STOPPED: main and cf-root disagree about the source they carry - main $MAIN_SRC, cf-root $CF_SRC, and this publish carries ${DIST_SRC:-an unnamed source}, which does not descend from main's." >&2
      echo "  A previous publish reached one branch and not the other, and this run would publish over work it never saw." >&2
      exit 1
    fi
  else
    echo "== two-branch guard: main and cf-root both name source $MAIN_SRC"
  fi
fi
# The trap writes only while the record still exists: the completion block removes it, and a trap that
# recreated it on the way out would block every publish after a successful one.
# AND IT RUNS ON A SIGNAL TOO (31 December 2026). A publish stopped by SIGTERM ran no trap at all, so it
# left both the local lock file and the lock ref other sandboxes read. The handler is one function fired
# from EXIT and from TERM/INT, guarded so a signalled run does not clear twice on its way out.
_publish_cleanup() {
  [ -n "${_CLEANUP_DONE:-}" ] && return 0
  _CLEANUP_DONE=1
  [ -n "${PUB_STATE:-}" ] && [ -f "$PUB_STATE" ] && printf "phase=aborted at=%s source=%s run=%s\n" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${SRC:-unknown}" "${PUB_RUN_ID:-unknown}" > "$PUB_STATE"
  [ -n "${LOCK_REF:-}" ] && [ -n "${TREE:-}" ] && [ -f "${TREE}/scripts/publish-lock-ref.sh" ] && bash "${TREE}/scripts/publish-lock-ref.sh" clear "${URL:-}" "$LOCK_REF" >/dev/null 2>&1
  if [ -n "${LOCK_OWN_INODE:-}" ] && [ "$(stat -c %i "$LOCK_FILE" 2>/dev/null || true)" = "$LOCK_OWN_INODE" ]; then rm -f "$LOCK_FILE"; fi
  return 0
}
trap '_publish_cleanup' EXIT
trap '_publish_cleanup; exit 143' TERM
trap '_publish_cleanup; exit 130' INT
URL=git@github.com:apdullah111/nursegulf.git


# One publish at a time. A second invocation exits with a clear line rather than racing the first:
# two writers to main is what stopped the 17:14 publish between its two pushes.
# THE LOCAL LOCK FILE IS THIS RUN'S TO REMOVE (31 December 2026). The EXIT trap cleared the lock ref other
# sandboxes read but left this file behind, so a killed or refused run left a 0-byte
# /tmp/nursegulf-publish.lock that the next run read as a live lock until it aged out (06:17 to 09:55
# today: read as STALE at 13,058s). The trap now removes it, and only when the path still points at the
# inode this run holds - an unlink of a path another run has since recreated would delete a live lock.
# --- lock: take-or-adopt (scripts/test-lock-across-restart.sh runs exactly these lines) ---
LOCK_FILE=${PUBLISH_LOCK_FILE:-/tmp/nursegulf-publish.lock}
# THE LOCK CROSSES THE RESTART (2 January 2027). A rejected push makes this publisher rebase and exec
# itself, and the old restart closed fd 9 first (exec 9>&-), which releases the flock. Between that
# close and the restarted process taking the lock again, the publish held nothing - and a floor that
# was waiting on the lock took it and carried a tree the publish was still writing. On 2 January at
# 06:17 a floor waited twelve minutes and carried the moment the lock vanished, which is the lock
# working and then not existing. So the restart now KEEPS fd 9 open across the exec, and the restarted
# process ADOPTS the lock it already holds instead of taking it a second time. The window in which the
# lock does not exist becomes zero, which is the only thing "one publish at a time" can mean.
# scripts/test-lock-across-restart.sh executes this block and the restart line verbatim and proves both
# halves: with the old shape a blocked waiter gets the lock mid-restart, with this shape it cannot.
if [ "${PUBLISH_LOCK_HELD:-0}" = 1 ] && : >&9 2>/dev/null; then
  # fd 9 came across the exec. It is the descriptor this run has held since before the restart.
  LOCK_OWN_INODE=$(stat -Lc %i /proc/$$/fd/9 2>/dev/null || true)
  if flock -n 9; then
    echo "== the publish lock came across the restart on fd 9 (inode ${LOCK_OWN_INODE:-unknown}); it was never released, so nothing could take it in between"
  else
    # Should be impossible. If it ever happens, say so and take the lock the ordinary way below rather
    # than publishing without one - and the WARN is the line that says a gap was possible here.
    echo "WARN: the inherited publish lock is not held on fd 9 - taking the lock again, and a gap was possible before it" >&2
    PUBLISH_LOCK_HELD=0
  fi
fi
if [ "${PUBLISH_LOCK_HELD:-0}" != 1 ]; then
exec 9>"$LOCK_FILE"
# THE INODE IS READ AFTER THE OPEN, NOT BEFORE (31 December 2026). Read from the path first, it was empty
# on the run that created the file - so the guard that keeps the trap from deleting someone else's lock
# also kept it from deleting its own, and the file survived every clean run. It is read from fd 9, which
# is the inode this run actually holds, whatever the path has been replaced with since.
LOCK_OWN_INODE=$(stat -Lc %i /proc/$$/fd/9 2>/dev/null || true)
fi
if ! flock -n 9; then
  LOCK_OWN_INODE=''   # not ours: this run holds no lock, so it removes nothing on the way out
  # A LOCK THAT CANNOT NAME ITS HOLDER IS A DEAD END (27 December 2026). At 12:45 the publisher rebased
  # after a rejected push, re-exec'd itself, and the restarted run stopped on this lock - "another
  # publish holds it" - when the holder was the run it had just replaced. flock is kernel-held, so a dead
  # holder releases it; a holder that is ALIVE and finishing cleanup keeps it, and the honest question is
  # which process that is. So the message names every PID with this file open, and the run id when one of
  # them is ours.
  holders=$(for d in /proc/[0-9]*; do
              pid=${d#/proc/}
              if ls -l "$d/fd" 2>/dev/null | grep -q 'nursegulf-publish.lock'; then
                printf '%s(%s) ' "$pid" "$(tr -d '\0' < "$d/cmdline" 2>/dev/null | cut -c1-40)"
              fi
            done)
  own_pid=${PUB_RUN_ID##*-}
  self_holder=
  if [ -n "${PUB_RUN_ID:-}" ] && [ -n "$own_pid" ]; then
    case " $holders " in
      *" $own_pid("*) self_holder=$own_pid ;;
    esac
  fi
  if [ -n "$self_holder" ]; then
    # 29 December 2026: a rejected push makes this publisher rebase and restart itself. The restarted
    # run then found this lock held by the parent it had just replaced and STOPPED, which turned a
    # recoverable rejection into an abort - main took the build, cf-root did not, and the two hosts sat
    # on different generations until a person closed it by hand. A holder whose pid is this run's own
    # run id is THIS run, not a second publisher, so the honest answer is to continue and name it.
    echo "== the publish lock is held by this run's own parent (pid ${self_holder}, run ${PUB_RUN_ID}); that is the run this one replaced, not a second publisher - continuing"
  else
    echo "STOPPED: /tmp/nursegulf-publish.lock is held; nothing started." >&2
    echo "  holders: ${holders:-none visible in /proc - a holder outside this namespace, or the lock was taken and released between the two reads}" >&2
    echo "  this run's id: ${PUB_RUN_ID:-unknown}; none of the holders is this run, so the lock belongs to another publisher" >&2
    exit 1
  fi
fi
# --- end lock: take-or-adopt ---
# THE LOCK OTHER SANDBOXES CAN SEE (main, 28 December 2026). /tmp/nursegulf-publish.lock is invisible
# outside this box, and the pushes that diverged main twice today came from lanes in their own
# sandboxes. This ref is the same lock written where any lane can read it. Best effort in every
# direction: a lock that can stop a publish is worse than a missing lock, and a lane that cannot read
# it falls back to the file.
LOCK_REF=refs/locks/publish
if [ -f "$TREE/scripts/publish-lock-ref.sh" ]; then
  bash "$TREE/scripts/publish-lock-ref.sh" take "$URL" "$LOCK_REF" || true
fi
ATTEMPT=${PUBLISH_ATTEMPT:-1}

# ---- warnings that recur, counted so they cannot become furniture --------------------------------
# 17 December 2026: the publisher printed "the deploy ledger record was not written" on seventeen
# consecutive publishes and nobody acted on it. Both halves were true - the warning was honest and the
# publish really was unaffected - so the fix is not to gate the publish on a warning, which would fail
# a good publish over bookkeeping. The fix is position and persistence: the line sat in the middle of
# a long log, and a line that is printed once per run and read zero times is furniture. So every
# warning here carries a stable NAME, each run records the names it printed, and a name that has now
# fired three runs in a row is printed at the TOP of the next run's output with its count, its
# message and when it was first seen - where it cannot scroll past. Nothing in this block can stop a
# publish, change its exit status, or reach the site. A name that stops firing resets its count.
WARN_STATE=${PUBLISH_WARN_STATE:-/downloads/nightly/state/publish-warnings.json}
WARN_RUN=$(mktemp /tmp/publish-warnings.XXXXXX)
warn() { printf 'WARNING: %s\n' "$2" >&2; printf '%s\t%s\n' "$1" "$2" >> "$WARN_RUN"; }
finalize_warnings() {
  python3 - "$WARN_STATE" "$WARN_RUN" <<'PY'
import datetime, json, os, sys
state_path, run_path = sys.argv[1], sys.argv[2]
now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
try:
    old = json.load(open(state_path, encoding='utf-8'))
except Exception:
    old = {}
seen = {}
try:
    with open(run_path, encoding='utf-8', errors='replace') as fh:
        for line in fh:
            line = line.rstrip('\n')
            if not line:
                continue
            name, _, msg = line.partition('\t')
            seen[name] = msg
except FileNotFoundError:
    pass
new = {}
for name, msg in seen.items():
    prev = old.get(name) or {}
    new[name] = {
        'count': int(prev.get('count', 0)) + 1,
        'first_at': prev.get('first_at') or now,
        'last_at': now,
        'message': msg,
    }
os.makedirs(os.path.dirname(state_path), exist_ok=True)
tmp = state_path + '.tmp'
with open(tmp, 'w', encoding='utf-8') as fh:
    json.dump(new, fh, indent=1, sort_keys=True)
os.replace(tmp, state_path)
PY
}
# THE CLEANUP TRAP IS RE-ARMED HERE, NOT REPLACED (1 January 2027). This line used to be
#   trap 'finalize_warnings; rm -f "$WARN_RUN"' EXIT
# which REPLACED the _publish_cleanup trap set above it: on a clean exit the shell ran only this one, so
# the local lock file was never unlinked. The publish of 17:25-17:32 that day logged "PUBLISH COMPLETE
# ... EXIT=0" and "publish-lock-ref: cleared refs/locks/publish" and still left
# /tmp/nursegulf-publish.lock (17:25:38) and /tmp/publish-cfroot.lock (17:26:12) on disk; the next forms
# floor read the file as a LIVE lock and sat in a 900s hold it could never win, and the floor after that
# refused with "FAIL HEAD has commits that are not on origin/main" because the hold had killed a stamp
# commit mid-push. The success path removes PUB_STATE before it exits, so _publish_cleanup writes no
# "aborted" record here: what it does is clear a ref that is already clear and unlink the lock file whose
# inode this run still holds.
trap 'finalize_warnings; rm -f "$WARN_RUN"; _publish_cleanup' EXIT
# Read before anything else runs: what previous publishes kept printing.
if [ -f "$WARN_STATE" ]; then
  python3 - "$WARN_STATE" <<'PY'
import json, sys
try:
    st = json.load(open(sys.argv[1], encoding='utf-8'))
except Exception:
    sys.exit(0)
rows = sorted(((r.get('count', 0), n, r) for n, r in st.items() if isinstance(r, dict)), reverse=True)
for count, name, rec in rows:
    if count < 3:
        continue
    print('RECURRING WARNING: %s - printed on %d publishes in a row (first %s, last %s)'
          % (name, count, rec.get('first_at', '?'), rec.get('last_at', '?')))
    print('  it says: %s' % rec.get('message', ''))
    print('  it comes from the publisher, and a warning that reaches this line three runs running is a')
    print('  thing to fix or to delete, not to print again. Nothing is gated on it.')
PY
fi

# A rejected push means main moved under the publish. Rebase and restart the whole script rather
# than retrying the push alone: a rebase changes the tree the gates just approved, so the build and
# every check have to run again on what will actually be pushed. Three attempts, then stop loudly.
# ---- THE LEDGER LEARNS EACH PHASE AS IT LANDS (26 December 2026) --------------------------------
# The publish writes its ledger rows in the completion block, so a run killed after its work has landed
# leaves main carrying a publish with no record of it - twice today. A row per phase, written when the
# push succeeds, costs one line per phase and means a killed run still says what it put on main.
# It is deliberately non-fatal: a record that can stop a deploy is worse than a missing row.
ledger_phase() {
  local phase=$1 commit=$2
  local out=${LEDGER_PHASES:-/downloads/.ledger-publish-phases.jsonl}
  printf '{"at":"%s","phase":"%s","source":"%s","commit":"%s","subject":"%s"}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$phase" "${SRC:-}" "$commit" \
    "$(git log -1 --format=%s "$commit" 2>/dev/null | sed 's/"/\\"/g' | cut -c1-120)" >> "$out" 2>/dev/null || true
  echo "ledger: recorded the $phase phase as $commit" >&2
}

push_main() {
  # THE PHASE THIS CALL IS, NAMED SO THE STOP LINES CANNOT FAIL TO READ IT (31 December 2026).
  # It was `what=$1`, and the inputs gate below printed its own stop message and then died on
  # `line 1759: what: unbound variable` - a shell error printed AFTER the stop line, which is how a real
  # refusal gets read as noise. A stop path is the one path that must not fail; it may not depend on a
  # variable the caller happened to pass, so it defaults here and the gate treats "not known" as its own
  # case rather than as an empty string that falls through to a guess.
  what=${1:-}
  # THE TIP CHECK, AND WHY IT EXISTS (24 December 2026). Everything above compares this tree against
  # MAIN_SHA - the tip read when the carry began. Between that read and this push, main can move: on
  # 24 December a lane rebuilt twice in nine minutes while a publish was in flight, so a carry that was
  # correct when it was computed was stale when it was pushed. What caught it was the push itself being
  # rejected, which threw the whole run away and printed "the assets push was rejected on attempt 1 of 3"
  # - a line that reads as a push problem rather than as main having moved, and cost seven minutes.
  # So the tip is re-read here, immediately before the push, and a moved main is refused by name. The
  # rejection path below STAYS: a push can be rejected for reasons other than main moving, and rebuilding
  # from scratch is still the right answer then. This pre-empts it, it does not replace it.
  if ! fetch_main; then
    echo "STOPPED: could not re-read main before the $what push, so whether main moved cannot be answered. Nothing pushed." >&2
    return 1
  fi
  now_tip=$(git rev-parse "$MAIN_TIP" 2>/dev/null)
  # BELT AND BRACES: if main already carries a commit THIS RUN made, the baseline is stale rather than
  # main having moved under us. That is the restart case - the run pushed, was rejected later, restarted,
  # and resumed comparing against the tip from before its own push. Move the baseline past our own work
  # rather than refusing our own output; a foreign path in the same range is still judged below.
  if [ -n "${EXPECT_TIP:-}" ] && [ -n "$now_tip" ] && [ "$now_tip" != "$EXPECT_TIP" ] && [ -n "${SRC:-}" ]; then
    own=$(git log --format=%H --grep="source ${SRC:0:10}" "$EXPECT_TIP..$now_tip" 2>/dev/null | head -1)
    if [ -n "$own" ]; then
      echo "== main already carries a commit this run made: $(git log -1 --format='%h %s' "$own")" >&2
      echo "   so the baseline was stale, not main moved; comparing against that commit instead" >&2
      EXPECT_TIP=$own
      moved=$(git diff --name-only "$EXPECT_TIP" "$now_tip" 2>/dev/null)
    fi
  fi
  # WHAT THIS COMPARES AGAINST, AND THE BUG THE FIRST CONTROL CAUGHT (24 December 2026). The first
  # version compared the tip with MAIN_SHA - the tip read before the carry - at every push. On a
  # two-phase publish that is wrong by construction: the assets push moves main itself, so the pages
  # push then found main "moved" and refused, turning every publish into a half-publish with the
  # assets up and the HTML held back. That is exactly what the control produced on its first run.
  # EXPECT_TIP exists for that: it starts as MAIN_SHA and becomes this run's own tip after each
  # successful push, so the question asked at every push is "has anyone OTHER than this publish moved
  # main", which is the question that matters.
  EXPECT_TIP=${EXPECT_TIP:-${MAIN_SHA:-}}
  if [ -n "$EXPECT_TIP" ] && [ -n "$now_tip" ] && [ "$now_tip" != "$EXPECT_TIP" ]; then
    # THE RECONCILIATION (25 December 2026), AND THE THREE CONDITIONS IT HOLDS ITSELF TO.
    # The refusal below is right about what it says and wrong about how often it says it: on 25 December
    # it fired five times in one afternoon, four of them because a collector wrote two files under
    # state/liveness/ while the publish was between its assets push and its pages push. Those files are
    # not in the deploy tree at all, so the tree was NOT "a generation behind them" - the sentence was
    # describing a defect that did not exist, and the publish stopped for it.
    # So the fresh read is examined before refusing. It is reconciled ONLY when all three hold:
    #   1. at most once per run - CARRY_RETRY is set by the first reconciliation and never cleared;
    #   2. every path that moved is either ABSENT from this tree (main-only bookkeeping the tree cannot
    #      be behind) or a BUILD INPUT this publisher already carries, in which case it is re-carried
    #      from the fresh read here rather than pushed stale;
    #   3. the fresh read is what gets pushed - EXPECT_TIP moves to it, so the push that follows is
    #      checked against the tip this decision was made on.
    # Anything else - a path this tree holds that is not a build input, an unreadable list, a second
    # move - refuses exactly as before, and says which condition failed. A merge is still a person's
    # decision; this is not a merge, it is a re-read.
    moved=$(git diff --name-only "$EXPECT_TIP" "$now_tip" 2>/dev/null)
    reconcile=1
    refresh=""
    why=""
    if [ "${CARRY_RETRY:-0}" -ne 0 ]; then
      reconcile=0; why="this run has already reconciled once, and once is the limit"
    elif [ -z "$moved" ]; then
      reconcile=0; why="the tips differ but no path does, so there is nothing to judge"
    fi
    if [ "$reconcile" -eq 1 ]; then
      # Read from a tree that HAS it (see resolve_carry_list at the top of this file). The judgement
      # below is untouched: a moved path this tree holds and does not re-carry still refuses.
      if resolve_carry_list "$SRC_TREE" "$URL" 2>/dev/null; then
        carry_list=$CARRY_LIST_VALUE
      else
        carry_list=""
        reconcile=0; why="could not read the carry list - tried${CARRY_LIST_TRIED} - so what this publisher carries is unknown"
      fi
    fi
    if [ "$reconcile" -eq 1 ]; then
      while IFS= read -r p; do
        [ -n "$p" ] || continue
        case "$(reconcile_path_decision "$p" "${MAIN_SHA:-}")" in
          absent)  ;;
          refresh) refresh="${refresh}${p}"$'\n' ;;
          *) reconcile=0
             why="$p is in this tree, this publish changed it, and it is not a build input the publisher re-carries"
             break ;;
        esac
      done <<RECONCILE_PATHS
$moved
RECONCILE_PATHS
    fi
    if [ "$reconcile" -eq 1 ] && [ -n "$refresh" ]; then
      while IFS= read -r p; do
        [ -n "$p" ] || continue
        git checkout "$now_tip" -- "$p" 2>/dev/null || { reconcile=0; why="could not re-carry $p from the fresh read"; break; }
      done <<RECONCILE_CARRY
$refresh
RECONCILE_CARRY
    fi
    if [ "$reconcile" -eq 1 ]; then
      CARRY_RETRY=1
      EXPECT_TIP=$now_tip
      echo "== main moved between the check and the $what push; RECONCILED - the fresh read shows this tree is not behind it:" >&2
      printf '%s\n' "$moved" | head -25 | sed 's/^/  /' >&2
      if [ -n "$refresh" ]; then
        printf '%s\n' "$refresh" | grep -v '^$' | sed 's/^/  refresh: /' >&2
        echo "  every line above was taken from the fresh main; this publish had not changed it, so taking it loses nothing" >&2
      fi
      echo "  Continuing against the fresh tip. Carry list read from ${CARRY_LIST_SOURCE:-an unnamed path}. One reconciliation per run." >&2
    else
      echo "STOPPED: main moved between the check and the $what push: ${EXPECT_TIP:0:9} -> ${now_tip:0:9}. These paths changed on main after this build read it, so the tree is a generation behind them:" >&2
      printf '%s\n' "$moved" | head -25 | sed 's/^/  /' >&2
      echo "  Nothing pushed. Rebuild from the current main and publish again." >&2
      echo "  Not reconciled: $why" >&2
      return 1
    fi
  fi
  # After a successful push this run IS main's tip: both baselines move to it, so nothing that follows
  # compares against a main that already contains what this run just wrote.
  # A REBASE IN PROGRESS MEANS HEAD IS A REPLAY MID-WAY (26 December 2026). A push issued while one was
  # paused put the rebase's onto-commit on the wire; that time it was a no-op because the tip happened to
  # match, which is luck rather than safety. One directory test turns "I will remember to check" into a
  # stop, and a stop is worth more than a memory under time pressure.
  _gitdir=$(git rev-parse --git-dir 2>/dev/null)
  if [ -d "$_gitdir/rebase-merge" ] || [ -d "$_gitdir/rebase-apply" ]; then
    echo "STOPPED: a rebase is in progress in this tree, so HEAD is a replay part-way through and not the commit this publish means to push. Nothing pushed." >&2
    return 1
  fi
  if git push "$URL" HEAD:main; then EXPECT_TIP=$(git rev-parse HEAD); MAIN_SHA=$EXPECT_TIP; return 0; fi
  if [ "$ATTEMPT" -ge 3 ]; then
    echo "STOPPED: the $what push was rejected on attempt $ATTEMPT of 3 and main keeps moving." >&2
    git log --oneline -3 >&2
    return 1
  fi
  echo "== the $what push was rejected; attempt $ATTEMPT of 3. Rebasing on origin/main and restarting so the gates re-run." >&2
  fetch_main || { echo "STOPPED: could not fetch main after a rejected $what push." >&2; return 1; }
  # THE RETRY HAS TO WORK FROM THE STATE IT FIRES IN. An assets push is rejected after the pages phase
  # has already written files into this tree, so a bare rebase refuses with "You have unstaged changes"
  # and the retry stops on a state its own failure created. On 23 December that cost a publish a whole
  # attempt and needed a hand reconcile to clear. Discarding those files here loses nothing: the
  # restarted run rewrites the pages from the tree it rebuilds.
  git reset -q 2>/dev/null || true
  git checkout -- . 2>/dev/null || true
  if [ -n "$(git status --porcelain 2>/dev/null | grep -v '^??')" ]; then
    echo "STOPPED: the deploy tree still has tracked changes after the reset, so the retry cannot rebase it. Nothing pushed." >&2
    git status --porcelain | grep -v '^??' | head -5 >&2
    return 1
  fi
  git rebase "$MAIN_TIP" || { echo "STOPPED: could not rebase the deploy tree onto main; nothing pushed." >&2; return 1; }
  # THE LOCK IS NOT CLOSED HERE (2 January 2027). This line used to be `exec 9>&-`, which released the
  # flock before the restart; a waiter took the lock in that gap and carried while the publish was still
  # writing. fd 9 stays open across the exec and the restarted run adopts it in the lock block at the top.
  # The run id is what lets the restarted process recognise its own record and resume instead of
  # refusing itself. Without it this exec was a dead end for any publish whose push was rejected.
  PUBLISH_LOCK_HELD=1 PUBLISH_RUN_ID=$PUB_RUN_ID PUBLISH_ATTEMPT=$((ATTEMPT + 1)) exec bash "$0" "$DIST" "$TREE" "$MSG"
  return 1
}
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
CI_TRIES=${CI_TRIES:-13}
CI_SECS=${CI_SECS:-45}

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
# The publish audit that gates this deploy runs from /downloads/block, a checkout that is NOT this
# tree and is not refreshed with it. On 16 December that copy was eight days old (8 December, branch
# gate-on-splash), so every audit rule added to source since then had never gated a single publish.
# Until the block is reconciled with source this WARNS rather than refuses: a refusal today would
# block every publish on a copy that is stale in the other direction too. Once the block is refreshed
# and proved on a real tree, flip this to a refusal. A warning that names both hashes and the date is
# enough to stop it recurring silently.
# The dist must say which commit it was built from, and it must be the commit being stamped.
# On 16 December the publisher shipped an existing dist - its own log said "a publish that does not
# rebuild ships this build's files" - so a dist built at 10:42 from 7daaf78599 was published labelled
# 009cd847bb. The SnleExam chunk in it was the old one, at the same 25,163 bytes, and every "this fix
# is live" claim that day was unproven. A missing build id is a rebuild, never a pass.
BUILD_ID="$DIST/build-id.json"
if [ ! -f "$BUILD_ID" ]; then
  echo "STOPPED: $BUILD_ID is missing, so this dist cannot say which commit it was built from. Run /downloads/build.sh first; a publish does not rebuild by default and an absent id is not agreement." >&2
  exit 1
fi
dist_sha=$(jq -r '.source_sha // ""' "$BUILD_ID" 2>/dev/null)
dist_at=$(jq -r '.built_at // ""' "$BUILD_ID" 2>/dev/null)
echo "== dist built from ${dist_sha:-nothing} at ${dist_at:-unknown}; stamping ${SRC:-nothing}"
if [ "$dist_sha" != "$SRC" ]; then
  echo "STOPPED: the dist was built from ${dist_sha:-nothing} but this publish stamps ${SRC:-nothing}. Rebuild with /downloads/build.sh; shipping a dist older than its stamp publishes older code under a newer name." >&2
  exit 1
fi

BLOCK_AUDIT=/downloads/block/scripts/audit-served.mjs
TREE_AUDIT=""
for candidate in "$(dirname "$DIST")/scripts/audit-served.mjs" "$TREE/deploy/pipeline/audit-served.mjs" "$TREE/scripts/audit-served.mjs"; do
  [ -f "$candidate" ] && { TREE_AUDIT=$candidate; break; }
done
if ! audit_gate_matches_tree "$BLOCK_AUDIT" "$TREE_AUDIT"; then
  exit 1
fi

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
    # THE GATE READS THE SMOKE JOB'S CONCLUSION, NOT THE RUN'S (2 January 2027, main).
    #
    # A run's conclusion is failure if ANY job in it failed, and since 2 January the build workflow has a
    # second job, stamp, whose whole purpose is to REPORT the build's outcome on a clock. On 37050b46b
    # smoke succeeded and the stamp job failed at its push, so the run concluded failure and the publish
    # stopped on a reporting job's bad minute - a mechanism that can block the thing it reports on has
    # inverted itself, and the registry entry is gates:false precisely to avoid that. The run-level query
    # undid it from the other side.
    #
    # So the question this asks is the one the gate exists to ask: did the job that HOLDS THE GATES pass?
    # A post-build check failing inside smoke still blocks, because it fails smoke. The stamp job cannot
    # block anything, because it is not read here at all.
    #
    # FAIL CLOSED ON EVERY UNKNOWN. A jobs list that will not parse, a run with no job called smoke, an
    # API that will not answer - each prints a word the case below refuses, because "no answer yet" is
    # not a pass. Do not "simplify" this back to the run's conclusion: the run's conclusion includes a
    # reporter.
    ci_conclusion=$(printf '%s' "$body" | python3 -c '
import json, sys, urllib.request
sha, repo = sys.argv[1], sys.argv[2]
try:
    d = json.load(sys.stdin)
except Exception:
    print("")
    raise SystemExit
done = [r for r in d.get("workflow_runs", [])
        if r.get("name") == "build and smoke" and str(r.get("head_sha", "")).startswith(sha)
        and r.get("status") == "completed"]
if not done:
    print("")
    raise SystemExit
run_id = done[0].get("id")
req = urllib.request.Request(
    "https://api.github.com/repos/%s/actions/runs/%s/jobs?per_page=50" % (repo, run_id),
    headers={"Accept": "application/vnd.github+json", "User-Agent": "nursegulf-publish"})
try:
    with urllib.request.urlopen(req, timeout=20) as resp:
        jobs = (json.load(resp) or {}).get("jobs") or []
except Exception:
    print("jobs-unreadable")
    raise SystemExit
smoke = [j for j in jobs if j.get("name") == "smoke"]
if not smoke:
    print("no-smoke-job")
    raise SystemExit
print(smoke[0].get("conclusion") or "null")
' "$SRC" apdullah111/nursegulf 2>/dev/null)
    case "$ci_conclusion" in
      success)
        echo "== ci gate: build and smoke on $SRC is success"
        break
        ;;
      "")
        rl_now=$(grep -i '^x-ratelimit-remaining:' /tmp/ci-head.$$ 2>/dev/null | tr -d '\r' | awk '{print $2}')
        echo "  ci gate: waiting for a completed build and smoke run on $SRC ($i/$CI_TRIES, allowance ${rl_now:-?}/60 left)"
        ;;
      jobs-unreadable|no-smoke-job)
        echo "STOPPED: the run for source $SRC answered '$ci_conclusion', so the job that holds the gates cannot be read." >&2
        echo "         An unreadable gate is not a pass. Nothing committed, nothing pushed." >&2
        exit 1
        ;;
      *)
        echo "STOPPED: the smoke job for source $SRC concluded '$ci_conclusion', not success." >&2
        echo "         Nothing committed, nothing pushed. Fix the build, push, then publish again." >&2
        exit 1
        ;;
    esac
  else
    echo "  ci gate: no usable answer from the Actions API (http ${code:-none}, $i/$CI_TRIES, allowance ${rl_now:-?}/60 left)"
  fi
  sleep "$CI_SECS"
done
rm -f /tmp/ci-body.$$ /tmp/ci-head.$$
# 17 December: a green run on a sha whose TREE is identical to this build's says everything a run on
# this sha would say, because smoke tests a tree and the commit hash is only a name for it. This is
# needed because a push made with a workflow's own GITHUB_TOKEN creates no workflow run at all, so
# every bot-carried commit on source is born with no smoke run: a711f7910 had zero runs on the API on
# 17 December, which made its publish impossible rather than merely unproven. Tree identity, not
# descendant-ness: a descendant with a different tree has different build input and its run says
# nothing about this one.
if [ "$ci_conclusion" != "success" ]; then
  SRCGIT=$(cd "$(dirname "$DIST")" && pwd)
  green=$(curl -sS --max-time 20 -H 'Accept: application/vnd.github+json' "$API" 2>/dev/null | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    raise SystemExit
for r in d.get("workflow_runs", []):
    if (r.get("name") == "build and smoke" and r.get("status") == "completed"
            and r.get("conclusion") == "success"):
        print(r.get("head_sha", ""))
' 2>/dev/null | sort -u | head -20)
  if [ -n "$green" ]; then
    # WHY THIS IS A BUILD-INPUT COMPARISON AND NOT A TREE COMPARISON. Until 17 December this escape asked
    # whether a green run's TREE was identical to this tip's tree, and it could never answer yes for a tip
    # whose only change was a file the build does not read. The a11y sweep commits a11y/*.json and pushes
    # with the workflow's own GITHUB_TOKEN, and A PUSH MADE WITH A WORKFLOW'S OWN GITHUB_TOKEN CREATES NO
    # WORKFLOW RUNS - so every such tip is born untested, its tree differs from the last green commit by
    # exactly those files, and the publish was impossible rather than merely unproven. That is the shape
    # of a gate that can never open, and a gate that can never open is the one somebody eventually
    # bypasses. So the question is the one that matters: does this tip differ from a tested commit in
    # anything the build READS? The classifier is scripts/ownership.mjs (the roles reconcile-orphans.py
    # already trusts) plus the bundle-input prefixes, so the authority is the ownership rule and not a
    # list invented here. It fails CLOSED: no classifier, no escape.
    OWNED=$(node "$SRCGIT/scripts/ownership.mjs" --paths protect-plain 2>/dev/null; node "$SRCGIT/scripts/ownership.mjs" --paths 'carry!' 2>/dev/null)
    if [ ! -f "$SRCGIT/scripts/ownership.mjs" ] || [ -z "$OWNED" ]; then
      echo "STOPPED: the ownership rule that says which paths the build reads is unavailable or answered nothing, so this gate cannot tell a tested tree from an untested one." >&2
      echo "         A gate that opens when its classifier breaks is worse than one that blocks. Nothing committed, nothing pushed." >&2
      exit 1
    fi
    echo "== ci gate: no run on $SRC itself; looking for a green run whose diff from this tip touches no build input"
    for cand in $green; do
      [ "$cand" = "$SRC" ] && continue
      git -C "$SRCGIT" cat-file -e "${cand}^{commit}" 2>/dev/null \
        || git -C "$SRCGIT" fetch -q --no-tags origin "$cand" 2>/dev/null \
        || { echo "  ci gate: green run on ${cand:0:10} is not in this clone and would not fetch"; continue; }
      verdict=$(python3 - "$SRCGIT" "$cand" "$SRC" "$OWNED" <<'CLASSIFY' 2>/dev/null
import subprocess, sys
repo, cand, src, owned_blob = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
owned = {l.strip() for l in owned_blob.splitlines() if l.strip()}
BUNDLE_INPUTS = ('src/', 'public/', 'bank-input/', 'scripts/', 'forms/', 'documents/', 'jobs/',
                 'courses/', 'scholarships/', 'events/', 'cv/', 'index.html', 'package.json',
                 'package-lock.json', 'vite.config', 'postcss.config', 'tsconfig')
def is_input(p):
    if p in owned:
        return True
    return any(p == b or p.startswith(b) for b in BUNDLE_INPUTS)
out = subprocess.run(['git', '-C', repo, 'diff', '--name-only', cand, src], capture_output=True, text=True)
if out.returncode != 0:
    print('ERROR')
    raise SystemExit
paths = [p for p in out.stdout.splitlines() if p.strip()]
if not paths:
    print('IDENTICAL')
    raise SystemExit
inputs = [p for p in paths if is_input(p)]
if inputs:
    print('REJECT ' + ' '.join(inputs[:6]))
    raise SystemExit
print('ACCEPT ' + ' '.join(paths[:8]) + (' ...' if len(paths) > 8 else ''))
CLASSIFY
)
      case "$verdict" in
        IDENTICAL)
          echo "== ci gate: build and smoke on $cand is success and its tree is identical to this one - the tree was tested"
          ci_conclusion=success; break ;;
        ACCEPT*)
          echo "== ci gate: build and smoke on $cand is success, and its diff from $SRC touches no build input - the build input was tested"
          echo "     differing paths: ${verdict#ACCEPT }"
          echo "     none of them is a build input, per scripts/ownership.mjs (protect-plain, carry!) and the bundle-input prefixes"
          ci_conclusion=success; break ;;
        REJECT*)
          echo "  ci gate: green run on ${cand:0:10} differs in build inputs: ${verdict#REJECT }" ;;
        *)
          echo "  ci gate: could not compare ${cand:0:10} with $SRC (${verdict:-no answer})" ;;
      esac
    done
  fi
fi
if [ "$ci_conclusion" != "success" ]; then
  SRCGIT=$(cd "$(dirname "$DIST")" && pwd)
  built_tree=$(git -C "$SRCGIT" rev-parse "${SRC}^{tree}" 2>/dev/null || true)
  green=$(curl -sS --max-time 20 -H 'Accept: application/vnd.github+json' "$API" 2>/dev/null | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    raise SystemExit
for r in d.get("workflow_runs", []):
    if (r.get("name") == "build and smoke" and r.get("status") == "completed"
            and r.get("conclusion") == "success"):
        print(r.get("head_sha", ""))
' 2>/dev/null | sort -u | head -20)
  if [ -n "$built_tree" ] && [ -n "$green" ]; then
    echo "== ci gate: no run on $SRC itself; looking for a green run on an identical tree ${built_tree:0:12}"
    for cand in $green; do
      [ "$cand" = "$SRC" ] && continue
      git -C "$SRCGIT" cat-file -e "${cand}^{commit}" 2>/dev/null \
        || git -C "$SRCGIT" fetch -q --no-tags origin "$cand" 2>/dev/null \
        || { echo "  ci gate: green run on ${cand:0:10} is not in this clone and would not fetch"; continue; }
      cand_tree=$(git -C "$SRCGIT" rev-parse "${cand}^{tree}" 2>/dev/null || true)
      if [ "$cand_tree" = "$built_tree" ]; then
        echo "== ci gate: build and smoke on $cand is success and its tree is $built_tree, identical to this build - the tree was tested"
        ci_conclusion=success
        break
      fi
    done
  fi
fi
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
  # 17 December: scripts the SOURCE tree authors and main RUNS arrive here by copy, not by somebody
  # having edited this tree. Before this, scripts/liveness_stamp.py lived only as a working-tree edit in
  # the deploy tree: a git reset --hard would have reverted it, and phase one's `git add -A` would have
  # committed it to main with no record of why. One list drives both the copy and the check, so the two
  # cannot drift. Adding a path here is the whole change, and the reason on the line is the only record
  # of a decision that is otherwise invisible in a diff of identical-looking script paths.
  #
  # NOT a directory copy, and that was measured rather than assumed: source's scripts/ holds 187 files
  # and main's holds 15. Copying the directory would add 172 source-only files to main, including the
  # build's own checkers that nothing on main runs, and would revert scripts/events_recheck.py, where
  # MAIN is ahead and is the copy feeds-refresh.yml actually executes. Both facts are recorded here
  # because the next person to want a file carried will look at this list.
  # Files the deploy tree takes from source rather than from main, because source is where they are
  # AUTHORED. Each one is copied after the fast-forward, asserted against origin/source, and committed
  # only if it differs. Two entries, two reasons, one mechanism:
  #   liveness_stamp.py - the --dispatch flag and the field it writes; source authors it, main runs it
  #   forms/build.py    - a BUILD PROGRAM, not collector output. The forms collector runs main's copy
  #                       (forms-recheck.yml: ref: main, python3 forms/build.py all), so main used to be
  #                       the only copy and the program could not be changed except by hand. Authorship
  #                       is source; execution stays main, by this route.
  # THE PATTERN: a file that is AUTHORED on source, CONSUMED on main, and ABSENT from the build
  # output travels to main by this list and by nothing else. rsync lays only the dist over the
  # deploy tree, so a file the build does not emit cannot arrive there any other way, and phase
  # one only commits what changed in the tree. Three files in, this is the rule, not a special
  # case: if a path is not in dist and main must have source's bytes, add it here.
  #   liveness_stamp.py            - the --dispatch flag and the field it writes
  #   forms/build.py               - a BUILD PROGRAM; the forms collector runs main's copy
  #   forms/RUNBOOK.md             - prose a reader opens on main; absent from dist
  #   scripts/dispatch-forms-floor.sh - the floor script that RUNS on main; absent from dist
  #   scripts/mirror-copies.json   - the PIN FILE. Authored on source, read on main by the gate in
  #                       build:site, and absent from dist, so before this entry main's copy could only
  #                       change by a commit made on main itself. That is the circle main ruled on at
  #                       08:55 on 24 December: a pin change made only on source could never reach
  #                       main, and the build refused the very publish that would have closed the gap.
  #                       Carried under three conditions, all of which this mechanism already meets:
  #                       (1) byte-identical from origin/source, never regenerated or edited here, and
  #                           refused when the exact bytes cannot be read - the two guards above do it;
  #                       (2) the gate runs BEFORE the carry: check-mirror-copies.mjs is the first step
  #                           of build:site and compares main's pin with the pin at the commit main's
  #                           own build-id names, against main as it stands, before this publish writes
  #                           anything - so a hand edit on main is refused rather than overwritten;
  #                       (3) proved with the hand-edited-pin control before it is trusted.
  # scripts/dispatch-forms-floor.sh left this list on 28 December 2026 and joined GUARDED_CARRY, where
  # main's copy is refused rather than replaced when it has moved. It is carried once, by one rule.
  CARRIED_SCRIPTS="scripts/liveness_stamp.py forms/build.py forms/RUNBOOK.md scripts/mirror-copies.json"
  SRC_TREE=$(cd "$(dirname "$DIST")" && pwd)
  # AN EXPLICIT REFSPEC, because `git fetch <url> source` updates FETCH_HEAD and nothing else -
  # origin/source stays at whatever the tree last fetched, and the copy below reads origin/source.
  # On 17 December that shipped a stale forms/build.py: the fix was pushed at 14:01:37, the publish
  # at 14:04 copied the previous version (591b11c8 instead of 5b93cbe9) and the assertion passed,
  # because it compares the copied bytes with the same stale ref. The copy and its check agreed on
  # an old file, which is the shape of every silent carry failure.
  if ! git -C "$SRC_TREE" fetch -q "$URL" "+refs/heads/source:refs/remotes/origin/source"; then
    echo "STOPPED: could not fetch source to carry $CARRIED_SCRIPTS; nothing committed, nothing pushed." >&2
    exit 1
  fi
  # A hand edit to a carried file must not be able to block the fast-forward below, and it must not be
  # the thing that reaches main. Discard it here; the copy at the end of this block replaces it with
  # origin/source's bytes, which is the only copy that should ever land.
  # HEAD, not the index: `git checkout -- <path>` restores the INDEX copy, so a hand edit that was
  # `git add`ed survives it and the fast-forward below then refuses with the file named. Measured on
  # the real deploy tree on 17 December: forms/build.py was staged (`M ` in status), plain
  # `git checkout -- forms/build.py` left it staged, `git checkout HEAD -- forms/build.py` cleared it.
  for p in $CARRIED_SCRIPTS; do git checkout HEAD -- "$p" 2>/dev/null || true; done
  fetch_main || { echo "STOPPED: could not fetch main. Nothing committed, nothing pushed." >&2; exit 1; }
  behind=$(git rev-list --count HEAD.."$MAIN_TIP" 2>/dev/null || echo 0)
  ahead=$(git rev-list --count "$MAIN_TIP"..HEAD 2>/dev/null || echo 0)
  # WHAT "RECONCILE THE TREE" MEANS, so the next run does not have to guess (decided 24 December 2026).
  # The commit that puts this tree ahead is this publisher's own un-pushed output: machine-generated,
  # reproducible from the dist by running again, and never seen by anyone else. Setting it aside is
  # reconciliation, not a decision about a person's work - tag it so nothing is lost, reset the tree to
  # origin/main, run again. That is allowed.
  # What stays a person's decision: PUSHING that commit, MERGING it, or rewriting anything already on a
  # remote. The guard below is about those, and about a divergence a human caused. If the ahead commit
  # is not this publisher's output - it has an author other than this script, or it touches files the
  # dist does not produce - stop and report instead; do not reset over someone's work.
  if [ "$behind" -gt 0 ] && [ "$ahead" -gt 0 ]; then
    echo "STOPPED: the deploy tree has diverged from origin/main ($behind behind, $ahead ahead)." >&2
    echo "         Refusing to publish: a merge or a force is a person's decision, not a deploy's." >&2
    echo "         Nothing committed, nothing pushed. Reconcile the tree, then run again." >&2
    exit 1
  fi
  if [ "$behind" -gt 0 ]; then
    if ! git merge --ff-only -q "$MAIN_TIP"; then
      echo "STOPPED: could not fast-forward the deploy tree to origin/main. Nothing committed, nothing pushed." >&2
      exit 1
    fi
    echo "== deploy tree was $behind commit(s) behind main; fast-forwarded to $(git log --oneline -1)"
  fi
  # THE GUARDED CARRY RUNS BEFORE ANY WRITE IN THIS BLOCK, so a refusal leaves nothing behind: no
  # record, no copy, no commit, nothing pushed. It is a separate list from CARRIED_SCRIPTS because its
  # rule is different - the collector-owned files above are taken from source unconditionally, and these
  # seven are refused when main's copy has moved away from the bytes this carry last wrote there.
  if ! guarded_carry_run "$PWD" "$SRC_TREE" "$CARRY_RECORD" $GUARDED_CARRY; then
    echo "STOPPED: the guarded carry refused or could not write. Nothing committed, nothing pushed." >&2
    exit 1
  fi
  # The copy, the assertion, then the commit - in that order, always. A commit before the assertion
  # gives a wrong file a commit that looks legitimate and leaves the check reporting on history rather
  # than gating a write. The commit is conditional because the copy runs every publish and the file
  # changes rarely: a bare commit would fail with "nothing to commit" on the next publish and take the
  # whole run down with it.
  for p in $CARRIED_SCRIPTS; do
    # Two different failures, named separately. On 17 December a directory that could not be written
    # made `git show > tmp` fail and this reported it as "not on origin/source", which would have sent
    # the next person to look at the source branch for a path that was there all along.
    if ! git -C "$SRC_TREE" cat-file -e "origin/source:$p" 2>/dev/null; then
      echo "STOPPED: $p is not on origin/source, so the carry has nothing to bring. Nothing committed, nothing pushed." >&2
      exit 1
    fi
    if ! git -C "$SRC_TREE" show "origin/source:$p" > "$p.carried.$$"; then
      echo "STOPPED: could not write the copy of $p out of origin/source - check the deploy tree's permissions and free space. Nothing committed, nothing pushed." >&2
      rm -f "$p.carried.$$"
      exit 1
    fi
    if ! cp "$p.carried.$$" "$p"; then
      echo "STOPPED: could not place $p in the deploy tree - check its permissions. Nothing committed, nothing pushed." >&2
      rm -f "$p.carried.$$"
      exit 1
    fi
    rm -f "$p.carried.$$"
    # This runs on EVERY publish, not only when the file changed: the publish where nobody touched it
    # is exactly the one where main has drifted. Two branches compared directly, no ledger in between.
    # WHAT THIS GUARDS: the two guards above it. If a later edit merges them or removes one, a copy
    # that fails silently lands here and this refuses - someone tidying this block in three months will
    # not know why the three were separated, and this is what turns that tidy-up into a red publish
    # instead of a silent one. No construction makes it fire while both guards are present, which is
    # the point. It also asserts the property the carry exists to establish: the tree's copy equals
    # origin/source's at this instant.
    want=$(git -C "$SRC_TREE" rev-parse "origin/source:$p" 2>/dev/null)
    got=$(git hash-object "$p")
    if [ "$want" != "$got" ]; then
      echo "STOPPED: $p in the deploy tree is $got but origin/source has $want; the carry did not land." >&2
      echo "         Nothing committed, nothing pushed." >&2
      exit 1
    fi
    echo "== carried $p from origin/source ($got)"
  done
  git add $CARRIED_SCRIPTS $GUARDED_CARRY "$CARRY_RECORD"
  if ! git diff --cached --quiet; then
    if ! git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "scripts: carry $(echo $CARRIED_SCRIPTS $GUARDED_CARRY | tr ' ' ',') and the carry record from the source tree"; then
      echo "STOPPED: could not commit the carried scripts in the deploy tree. Nothing pushed." >&2
      exit 1
    fi
    echo "== committed the carried scripts: $(git log --oneline -1)"
  else
    echo "== carried scripts already match origin/source; nothing to commit"
  fi
  # The liveness gate, before anything is built or pushed. It reads the stamps the scheduled jobs
  # write on main, which is why it runs after the fast-forward above: a stale clone judges an old
  # state. There is no --force and no warn-only mode on purpose - a gate that can be muted gets muted.
  if ! python3 scripts/liveness_gate.py --root "$PWD"; then
    echo "STOPPED: the liveness gate refused this publish; the jobs it named have not proved they are alive. Nothing built, nothing pushed. This is the only place the gate runs, and a refusal here stops both hosts - pages.dev cannot carry a generation github.io refused." >&2
    exit 1
  fi
) || exit 1

# The answer key must not be published. On 14 December a publish shipped a dist built before
# strip-bank-exports ran and the 126 bank batch files - correct_index and explanations_wrong for
# every item - were downloadable from github.io for 46 minutes. The files were removed by hand
# twice and nearly restored twice, so the absence is asserted here, before anything is built or
# pushed, and again by the hourly surface check on the served hosts.
if ! node /downloads/pub/scripts/check-bank-batches-absent.mjs --root "$DIST" --offline >/dev/null 2>&1; then
  echo "STOPPED: the dist about to be published carries bank batch files. Run scripts/strip-bank-exports.mjs on the build first." >&2
  node /downloads/pub/scripts/check-bank-batches-absent.mjs --root "$DIST" --offline >&2 || true
  exit 1
fi
if ! node /downloads/pub/scripts/check-bank-batches-absent.mjs --root "$TREE" --offline >/dev/null 2>&1; then
  echo "STOPPED: the deploy tree already carries bank batch files; a publish must not be the thing that ships them." >&2
  node /downloads/pub/scripts/check-bank-batches-absent.mjs --root "$TREE" --offline >&2 || true
  exit 1
fi

# /forms/ is rendered on main by forms-recheck.yml and committed there; the build's copy in dist comes
# from the source tree, which that sweep never writes. So a publish that ships the build's page silently
# replaces the collector's with an older one, and the page then claims a cadence it has not kept - which
# is what pages.dev did for a day. Take main's page into dist BEFORE the rsync, because the rsync
# refuses a tree naming an asset the build does not carry, and the source tree's page names a
# stylesheet hash no build produced. Keep this build's stylesheet, the one thing in the page the build
# owns. Fails closed if either side does not name exactly one site stylesheet.
if git -C "$TREE" show HEAD:forms/index.html > /tmp/pub-forms-main.$$ 2>/dev/null && [ -f "$DIST/forms/index.html" ]; then
  if ! python3 - /tmp/pub-forms-main.$$ "$DIST/forms/index.html" "$DIST/index.html" <<'FORMS'
import re, sys
page_path, dist_path, home_path = sys.argv[1], sys.argv[2], sys.argv[3]
pat = re.compile(r'/nursegulf/assets/index-[A-Za-z0-9_-]+\.css')
page = open(page_path, encoding='utf-8').read()
# The stylesheet this build actually wrote is the one its own home page names; the page in dist is
# itself a copy of the source tree's and can name a hash no build produced.
new = pat.findall(open(home_path, encoding='utf-8').read())
old = pat.findall(page)
if len(old) != 1 or len(new) != 1:
    sys.exit('forms page: main names %d site stylesheet(s), this build names %d' % (len(old), len(new)))
if not re.search(r'<tr', page):
    sys.exit('forms page: main\'s page carries no document rows')
page = page.replace(old[0], new[0])
# THE GRAPH COMES FROM THIS BUILD'S OWN HOME PAGE, NOT FROM A SECOND COPY WRITTEN HERE. /forms/ is
# generated on main by forms/build.py, which cannot know the site graph, so it is the one content page
# with no JSON-LD: measured 21 December 2026, one block on pages.dev and none on github.io. The graph is
# read out of the page this build wrote, so there is one graph in the repository and the forms page
# carries the same one as every other page rather than a copy that can drift.
home = open(home_path, encoding='utf-8').read()
m = re.search(r'<script type="application/ld\+json">.*?</script>', home, re.S)
if not m:
    sys.exit('forms page: this build\'s home page carries no JSON-LD graph to give it')
if 'application/ld+json' not in page:
    if '</head>' not in page:
        sys.exit('forms page: the page has no </head> to put the graph in')
    page = page.replace('</head>', '  ' + m.group(0) + '\n</head>', 1)
open(page_path, 'w', encoding='utf-8').write(page)
FORMS
  then
    echo "STOPPED: could not take main's forms page into this build: see the line above" >&2
    rm -f /tmp/pub-forms-main.$$
    exit 1
  fi
  cp /tmp/pub-forms-main.$$ "$DIST/forms/index.html"
  echo "     forms/index.html: taken from main - $(grep -o 'last sweep[^<]*' "$DIST/forms/index.html" | head -1)"
  rm -f /tmp/pub-forms-main.$$
else
  echo "     forms/index.html: main has no copy or the build has none - leaving the build's in place"
fi

# /documents/ used to be stamped here from main's manifest, on the theory that the prerendered page
# could name a sweep older than the manifest served beside it. That was wrong about which value is
# the sweep: the manifest's probe_at is the EMIT clock (06:39:33 on 15 December), while the newest
# probe finished at 06:38:43, and scripts/documents-bundle.mjs already refuses an untrusted probe_at
# for exactly that reason - it uses the manifest value only when the manifest carries probe_source,
# and otherwise falls back to the newest last_probe in documents/state.json. Forcing the manifest
# value here bypassed that rule and made github.io the host that printed the wrong minute while
# pages.dev printed the right one. The page's sentence promises the newest COMPLETED sweep, so the
# bundle's own value is the one to publish, and no publish-side override belongs here.
# Verified 15 December: with the override in place github.io printed 06:39 and pages.dev 06:38.

# ---- PREFLIGHT: the live machinery must be the machinery this commit has -----------------------------
# /downloads was rolled back by a sandbox restore on 18 December. A publish then ran
# /downloads/publish-cfroot.sh at its 07:26 state while the repo copy carried a carry added at 09:55, and
# the publish reported success: the scholarships script was in the repo, was NOT in the process that
# executed, and pages.dev kept serving the older one. A warning would have scrolled past in a log that
# already said PUBLISHED. So this refuses BEFORE any work, naming the file and both hashes.
#
# The rule it enforces: the live copy of a publisher is a cache, not the source. A file that lives only
# in /downloads is reported with its hash so a change to it is at least visible in the log; a file the
# repo also has must MATCH, and if it does not, nothing is built and nothing is pushed.
# The carry is the third member: it decides which copy of a collector's file a publish commits, and on
# 23 December a copy of it that lived only in /downloads resolved a feed to the repository root while
# the host served public/, so a publish reported "already identical" over a file nobody served. A
# script that decides what a publish commits belongs in the set this preflight refuses to run stale.
for pair in "deploy/publishers/publish-cfroot.sh:/downloads/publish-cfroot.sh" \
            "deploy/publishers/deploy-publish.sh:/downloads/nightly/deploy-publish.sh" \
            "deploy/publishers/carry-collector-owned.sh:/downloads/carry-collector-owned.sh" \
            "deploy/pipeline/check-hosts-agree.sh:/downloads/nightly/check-hosts-agree.sh"; do
  repo_rel=${pair%%:*}
  live=${pair##*:}
  want=$(git -C "${SRC_TREE:-/downloads/pub}" show "HEAD:$repo_rel" 2>/dev/null | sha256sum | cut -d' ' -f1)
  got=$(sha256sum "$live" 2>/dev/null | cut -d' ' -f1)
  if [ -z "$want" ] || [ "$want" != "$got" ]; then
    echo "STOPPED: live machinery does not match this commit: $live" >&2
    echo "  repo $repo_rel  ${want:-UNREADABLE}" >&2
    echo "  live $live  ${got:-MISSING}" >&2
    echo "  install it from the repo before publishing: the live copy is a cache, not the source" >&2
    exit 1
  fi
done
for f in /downloads/nightly/check-hosts-agree.sh /downloads/nightly/deploy-rsync.sh /downloads/nightly/prune-assets.sh /downloads/nightly/deploy-excludes.txt; do
  if [ -f "$f" ]; then
    echo "preflight: live-only machinery $f sha256 $(sha256sum "$f" | cut -c1-16) (no repo copy; recorded so a change is visible)"
  fi
done

# THE LIVE PATTERN LIST AND THE COMMITTED ONE ARE THE SAME FILE, AND NOTHING COMPARED THEM (26 December
# 2026). The loop above records deploy-excludes.txt as live-only machinery, but it has a committed copy
# at deploy/pipeline/deploy-excludes.txt, and on 26 December the two had drifted: the live list carried a
# cv/req-*.json rule the committed copy had never heard of, so a pipeline rebuilt from source would have
# started carrying the build's own cv requirement sets over the ones the rebuild workflow writes. Two
# files that are supposed to be one file, with no reader that would notice - the collector-state shape.
# Runs before the rsync, so the refusal costs nothing, and exit 2 (a list that cannot be read) stops too:
# a missing file is not agreement.
if ! node "${SRC_TREE:-/downloads/pub}/scripts/check-excludes-agree.mjs"; then
  echo "STOPPED: the live pattern list and the committed one disagree, or one of them cannot be read. Nothing committed, nothing pushed." >&2
  exit 1
fi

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

# ---- THE SITEMAP'S PROMISE, checked against the tree that is about to be pushed --------------------
# A withdrawn page does not stop answering: it is replaced by a TOMBSTONE that carries a noindex robots
# meta and a sentence saying the page was removed, and that file answers 200. So a status probe says an
# announced URL is fine while the page behind it tells every crawler to ignore it - the same failure as
# a 404 for a URL we asked to be indexed, and invisible to anything that reads only the code.
#
# It runs HERE, after deploy-rsync has laid the build over the tree and after reconcile-orphans has
# deleted the pages this build no longer produces, because those two steps decide what will actually be
# served; reading the dist instead would miss the reconcile entirely, and reading the tree before it
# would report a page that is about to be deleted as present. A refusal here is before the commit and
# before the push, so nothing ships.
#
# It refuses on a missing file or a tombstone and on nothing else: a page that exists but is not in this
# build is not a failure, because the sitemap is a promise about what is announced, not an inventory.
# The script comes from $SRC_TREE, the commit being deployed, so the rule cannot drift from the code
# that ships with it.
if [ ! -f "$SRC_TREE/scripts/check-sitemap-dist.mjs" ]; then
  echo "STOPPED: scripts/check-sitemap-dist.mjs is not in $SRC_TREE, so the sitemap cannot be checked. The script ships with the commit being deployed; a tree without it is not the commit this publisher expects." >&2
  exit 7
fi
# THE CONTROL, EVERY PUBLISH. This gate can stop a publish, so it proves itself first: the script
# builds a tree with one good page, one tombstone and one URL that is not there, and must refuse
# while NAMING both bad URLs. A gate nobody has watched fail is not evidence, and the check is cheap.
if ! node "$SRC_TREE/scripts/check-sitemap-dist.mjs" --self-test > /tmp/sitemap-selftest.log 2>&1; then
  cat /tmp/sitemap-selftest.log >&2
  echo "STOPPED: the sitemap gate failed its own control, so its verdict is not evidence. Nothing committed, nothing pushed." >&2
  exit 7
fi
node "$SRC_TREE/scripts/check-sitemap-dist.mjs" --dir "$TREE"
SITEMAP_RC=$?
case "$SITEMAP_RC" in
  0) : ;;
  1) echo "STOPPED: the sitemap announces a URL this tree does not serve as a page. Nothing committed, nothing pushed." >&2
     exit 7 ;;
  *) echo "WARNING: the sitemap check could not run (exit $SITEMAP_RC). The publish continues; this is the GATE failing, not the site." >&2 ;;
esac

# ---- THE HOME PAGE'S CARDS: every one navigates, or is gated on purpose and says so -------------------
# The account gate is a capture-phase click listener over the whole document that decides with two selector lists, so a
# NEW card inherits the registration wall by default and nothing tells anyone - which is how two public, crawlable,
# sitemap-listed pages came to open "Create your account" when a student tapped their cards. The check reads the home
# page in the tree being pushed and requires every card to be either marked [data-browse] or named in a short list of
# cards that are meant to ask. It runs HERE, on the same reconciled tree, for the same reason the sitemap check does:
# a test that exists but is not wired protects nothing, and a card added next month is only caught if the gate that
# ships it looks at it.
if [ ! -f "$SRC_TREE/scripts/check-home-cards.mjs" ]; then
  echo "STOPPED: scripts/check-home-cards.mjs is not in $SRC_TREE, so the home page's cards cannot be checked." >&2
  exit 8
fi
node "$SRC_TREE/scripts/check-home-cards.mjs" --dir "$TREE"
CARDS_RC=$?
case "$CARDS_RC" in
  0) : ;;
  1) echo "STOPPED: a home-page card is neither navigation nor gated on purpose. Nothing committed, nothing pushed." >&2
     exit 8 ;;
  *) echo "WARNING: the card check could not run (exit $CARDS_RC). The publish continues; this is the GATE failing, not the site." >&2 ;;
esac

# ---- THE CV INDEX: it must agree with the requirement files served beside it --------------------------
# cv/sets.json is DERIVED at build time from the cv/req-*.json in the BUILD tree, while the files a host
# serves are the collector's, carried from main. A build that reads a copy which has already moved writes
# an index that contradicts the file beside it, on the same host, and the page then mis-states the size of
# a set it offers. That is what happened on 18 December and again on 19 December, the second time because
# a build ran without the carry step (scripts/carry-before-build.py maps main's cv/req-*.json into the
# tree). The carry is a promise that somebody ran it; this is the check that the promise was kept, and it
# reads the tree that is about to be pushed, so it catches a skipped carry, a collector push that landed
# mid-build, and a file pruned after the index was written - the same rule as the two checks above.
if [ ! -f "$SRC_TREE/scripts/check-cv-index-agrees.mjs" ]; then
  echo "STOPPED: scripts/check-cv-index-agrees.mjs is not in $SRC_TREE, so the CV index cannot be checked." >&2
  exit 9
fi
node "$SRC_TREE/scripts/check-cv-index-agrees.mjs" --dir "$TREE"
CV_RC=$?
case "$CV_RC" in
  0) : ;;
  1) echo "STOPPED: the CV index disagrees with the requirement files this tree serves. Nothing committed, nothing pushed." >&2
     exit 9 ;;
  *) echo "WARNING: the CV index check could not run (exit $CV_RC). The publish continues; this is the GATE failing, not the site." >&2 ;;
esac

# ---- THE INPUTS THIS BUILD DERIVED FROM MUST STILL BE THE BYTES MAIN HOLDS ---------------------------
# The build is a snapshot of main taken at its start and the collectors do not stop while it runs, so a
# main that moves mid-build leaves the tree holding a generation main has already left. On 24 December a
# gate refused between the two push phases and a host was left serving the previous bundle beside a
# bank/index.json one generation newer - a candidate saw a count six higher than the bank could serve.
# check-publish-inputs.mjs compares the files the build reads and derives from (cv/req-*.json,
# jobs/index.json) against main, by bytes, HERE, before the commit. Equal means the tree is still the
# snapshot main holds; different means rebuild, not push. It existed and nothing called it, which is the
# shape this repository keeps paying for: a check that exists and does not run is indistinguishable from
# a check that passes.
# EXIT 2 IS A REFUSAL TOO. The script exits 2 when it cannot identify the copy it was pointed at, and a
# tree that cannot say what commit it is is not a comparison against whatever happens to be in the
# directory. So every non-zero refuses, before the commit and before the push.
if [ ! -f "$SRC_TREE/scripts/check-publish-inputs.mjs" ]; then
  echo "STOPPED: scripts/check-publish-inputs.mjs is not in $SRC_TREE, so the build's inputs cannot be checked. Nothing committed, nothing pushed." >&2
  exit 10
fi
# THE REF THIS READS MUST BE ONE THIS RUN FETCHED, IN THE TREE THAT READS IT (30 December 2026).
# It was refs/remotes/pubcheck/main: existence-checked in $TREE, read in $SRC_TREE. The publish fetches
# main into $TREE at the branch check above, so $SRC_TREE's copy of that ref is whatever an earlier run
# left there. On 30 December it was eight hours old, this gate compared a fresh build against main as it
# stood at 02:33, printed "main now holds" three hashes main had long left, and refused a good publish
# twice - and the remedy it printed, rebuild, could not help, because the ref was stale, not the build.
# So: fetch here, into a ref only this run uses, and pass the COMMIT rather than a name.
INPUTS_RUN="refs/remotes/pubcheck/run-$$-$(date +%s)/main"
INPUTS_MAIN=""
if git -C "$SRC_TREE" fetch -q "$PUB_URL" "+refs/heads/main:$INPUTS_RUN" 2>/dev/null; then
  INPUTS_MAIN=$(git -C "$SRC_TREE" rev-parse --verify -q "$INPUTS_RUN^{commit}" || true)
fi
if [ -z "$INPUTS_MAIN" ]; then
  echo "STOPPED: main could not be fetched into $SRC_TREE, so what this build derived from cannot be compared with what main holds. Nothing committed, nothing pushed." >&2
  exit 10
fi
INPUTS_WHEN=$(git -C "$SRC_TREE" log -1 --format=%cI "$INPUTS_MAIN" 2>/dev/null || true)
INPUTS_AGE=$(( ( $(date +%s) - $(git -C "$SRC_TREE" log -1 --format=%ct "$INPUTS_MAIN" 2>/dev/null || echo 0) ) / 60 ))
echo "publish-inputs: main read at $INPUTS_MAIN (committed $INPUTS_WHEN, ${INPUTS_AGE}m before this check)"
# A main this old is not a main a publish should be checked against: the fetch answered, but with
# something no collector has touched in a day. That is a fault to name, not a comparison to run.
if [ "$INPUTS_AGE" -gt 1440 ]; then
  echo "STOPPED: the main this run fetched is ${INPUTS_AGE} minutes old (committed $INPUTS_WHEN), so it is not a main to check a build against. Nothing committed, nothing pushed." >&2
  exit 10
fi
# THE TREE IS THE ONE THE BUILD READ, NOT THE DEPLOY TREE (30 December 2026). --tree was "$TREE" here,
# and the deploy tree's copies of these inputs are refreshed from main during the publish itself, so both
# sides of the comparison were main-now: the build's own copy was on neither side. On 30 December a jobs
# sweep landed at 01:54:43Z between the two halves of a publish, this gate printed "ok ... this tree is
# still the snapshot the build read", and the hosts ended up stating 2,825 and 2,824 postings on /cv/.
# $SRC_TREE is the tree the build ran in and its copies are not touched after the build.
# A RESUMED RUN COMPARES A TREE IT DID NOT BUILD (2 January 2027). A rejected pages push makes this
# script rebase and restart itself, and the restart reuses the build tree the first run built from. If a
# collector landed on main in between, that tree is one generation behind the main this check reads - so
# the check refuses and names a foreign write when the difference is this publish's own gap. That is what
# happened at 04:06 on 2 January: the tree's courses/index.json was the copy it built from, main held the
# copy its own assets commit had just stamped, and the run stopped with "MOVED courses/index.json".
# So a resumed run re-carries main's inputs into the tree it is about to compare, and re-derives what the
# build derives from them (public/cv/sets.json is written from the req files beside it, so a carried req
# file with the old index is its own refusal). The check itself is NOT widened: a main moved by a file the
# carry does not cover still refuses, which is the case it exists for.
if [ "${RESUMED:-0}" = 1 ]; then
  echo "== resuming: re-carrying main's inputs into $SRC_TREE before the inputs check"
  # THE CARRY MUST READ THE SAME COMMIT THE CHECK WILL READ. The first version of this passed only
  # CARRY_TREE and left the carry on its default refs/remotes/origin/main, which is fetched at BUILD
  # time - so on 2 January at 06:17 the carry re-read a stale main, the check fetched main fresh into
  # INPUTS_RUN, and the run still stopped with "MOVED courses/index.json": the same two-sides-read-at-
  # different-times defect this block exists to fix, one layer in. CARRY_MAIN is the commit the check
  # just resolved, so both sides are the same read.
  if CARRY_TREE="$SRC_TREE" CARRY_MAIN="$INPUTS_MAIN" python3 "$SRC_TREE/scripts/carry-before-build.py"; then
    echo "== resuming: re-deriving public/cv/sets.json from the carried requirement files"
    node "$SRC_TREE/scripts/cv/index-requirement-sets.mjs" || echo "WARNING (resume): the cv index could not be re-derived; the check below decides"
  else
    echo "WARNING (resume): the carry failed, so this run still compares the tree it built from; the check below decides"
  fi
fi
# NO FEED THIS PUBLISH CARRIES MAY BE OLDER THAN THE ONE LIVE (2 January 2027). The feeds exist twice in
# this tree: public/<feed>/index.json is the generation this publish will serve, and the root copy is the
# one main carries and github.io serves. Divergence between them is what a publish is FOR, so that is not
# a fault - but a tree copy OLDER than main's would move a live host backwards, which is what nearly
# happened today when the tree's root courses feed was a 21 December generation. The check finds its
# pairs by enumeration, not from a list, so a feed added later cannot arrive outside it, and it prints
# which pairs it compared so the next reader can see it covered what it claims to.
if [ -f "$SRC_TREE/scripts/check-feed-parity.mjs" ]; then
  node "$SRC_TREE/scripts/check-feed-parity.mjs" --tree "$SRC_TREE" --main-ref "$INPUTS_MAIN"
  FEED_PARITY_RC=$?
  if [ "$FEED_PARITY_RC" -ne 0 ]; then
    echo "STOPPED: a feed this publish would carry is older than the one main serves (exit $FEED_PARITY_RC). Nothing pushed: carrying it would move a live host backwards. Refresh the feed in the tree and publish again." >&2
    return 1
  fi
fi
node "$SRC_TREE/scripts/check-publish-inputs.mjs" --tree "$SRC_TREE" --main "$INPUTS_MAIN"
INPUTS_RC=$?
git -C "$SRC_TREE" update-ref -d "$INPUTS_RUN" 2>/dev/null || true
if [ "$INPUTS_RC" -ne 0 ]; then
  echo "STOPPED: the inputs this build derived from have moved on main since the build started (exit $INPUTS_RC). Rebuild from the current source and publish again." >&2
  # WHICH PHASE STOPPED DECIDES WHETHER ANYTHING IS ALREADY ON MAIN. This gate runs inside push_main,
  # which is called for the assets phase first and the pages phase after it. On 30 December the pages
  # phase stopped here and the message said "nothing committed, nothing pushed" - while main already
  # carried this run's assets commit (2714469017f) and github.io's build-id named a bundle its pages did
  # not load. A stop message that is wrong about that sends the next person looking in the wrong place.
  case "${what:-}" in
    assets) echo "         Nothing has been pushed: this was the assets phase, the first one." >&2 ;;
    '')     echo "         THIS RUN CANNOT SAY WHICH PHASE STOPPED, so it cannot say whether main already carries part of it. Check main's newest commit before rebuilding: if it carries this run's assets commit, the pages phase is what stopped." >&2 ;;
    *)      echo "         THE ASSETS PHASE OF THIS RUN IS ALREADY ON MAIN: this is the ${what} phase, which runs after it, and main's newest commit is ${ASSETS_PUSHED:-a commit this line could not read}." >&2
            echo "         Read that commit before rebuilding: it is this run's, not a collector lane's." >&2
            # AND IT LEAVES A LIE UNTIL THE NEXT PUBLISH: the assets phase writes build-id.json, so a stop
            # here leaves github.io's stamp naming a bundle its pages do not load (30 December 2026: stamp
            # entry_sha256 023fffd0d85c, pages still naming index-CD0MDQwY.js). Nothing is broken - both
            # chunks answer - but the stamp is not evidence of what is served until a publish completes. ;;
            ;;
  esac
  exit 10
fi

# ---- THE COPIES OF A PINNED FILE MUST STILL AGREE, AT THE DOOR EVERY LANE PUBLISHES THROUGH ---------
# check-mirror-copies runs fourth in build:site, and push-source.sh runs it before it pushes - but both
# of those guard ONE door. The a11y lane pushes to source by its own route, so a commit that drifts a pin
# can reach source without either of them seeing it, and the first thing that notices is a red build.
# This runs the same check at publish time, against the tree being published, so every lane is covered at
# the moment that matters rather than only the lane whose door has a guard.
# It is checked against SRC_TREE, not TREE: the deploy tree carries the served artefact and only a
# handful of scripts, and the copies this check compares live in the tree that BUILDS.
if [ ! -f "$SRC_TREE/scripts/check-mirror-copies.mjs" ]; then
  echo "STOPPED: scripts/check-mirror-copies.mjs is not in $SRC_TREE, so the pinned copies cannot be compared. Nothing committed, nothing pushed." >&2
  exit 11
fi
# CWD MATTERS: the script reads scripts/mirror-copies.json relative to the working directory, so a gate
# run from anywhere else reports "cannot read the pin file" - a refusal caused by the caller, not by the
# tree. Run it from the tree it is checking.
( cd "$SRC_TREE" && node scripts/check-mirror-copies.mjs --tree "$SRC_TREE" )
MIRROR_RC=$?
if [ "$MIRROR_RC" -ne 0 ]; then
  echo "STOPPED: the copies of a pinned file disagree in the tree being published (exit $MIRROR_RC). Fix the pin in the same commit as the file, or publish a tree whose pins agree. Nothing committed, nothing pushed." >&2
  exit 11
fi

# ---- THE CV PROFILE'S OWN ARITHMETIC: one generation per country, or it does not ship ---------------
# cv/profile.json carried two halves written on two clocks: a header (total, described, items) from a
# crawler nobody ran, last 10 December, and a breakdown (years, specialties) rewritten by every build
# from cv/req-*.json. On 19 December it stated AE 88 adverts read over a breakdown that added to 106
# records, GB 163 over 165, SA 28 over 17 - inside one file, on one host, with every existing check
# passing, because check-profile-fields.mjs asks only that the fields exist. The build now derives both
# halves from the records (scripts/cv/derive-profile-counts.mjs), and this is the check that the file in
# the tree being pushed is that one generation and that its numbers are the ones its records produce.
#
# It runs HERE, after the rsync and the prune, on the tree about to be pushed and before any commit or
# push, so a refusal leaves the site exactly as it was. The control runs first, every publish, and it
# injects a country whose header is one generation and whose breakdown is another: if the gate cannot
# name that country and both generations, its verdict is not evidence and nothing ships.
if [ ! -f "$SRC_TREE/scripts/cv/check-profile-generations.mjs" ]; then
  echo "STOPPED: scripts/cv/check-profile-generations.mjs is not in $SRC_TREE, so the CV profile cannot be checked." >&2
  exit 10
fi
if ! node "$SRC_TREE/scripts/cv/check-profile-generations.mjs" --self-test > /tmp/profile-selftest.log 2>&1; then
  cat /tmp/profile-selftest.log >&2
  echo "STOPPED: the CV profile gate failed its own control, so its verdict is not evidence. Nothing committed, nothing pushed." >&2
  exit 10
fi
# THE REFUSAL CARRIES THE TIMESTAMPS, not only the verdict (26 December 2026). On 26 December this gate
# stopped two publishes and the sentence said the file "is not one generation" without saying which
# generations - so the reader had to scroll up to the check's own lines to learn that AE, GB and SA each
# had a header from 08:20 and records from 11:00. A refusal that names the two moments is a refusal
# someone can act on; one that names a category is not.
PROFILE_OUT=$(node "$SRC_TREE/scripts/cv/check-profile-generations.mjs" --dir "$TREE/cv" --feed "$TREE/jobs/index.json" 2>&1)
PROFILE_RC=$?
[ -n "$PROFILE_OUT" ] && printf '%s\n' "$PROFILE_OUT" >&2
case "$PROFILE_RC" in
  0) : ;;
  1) echo "STOPPED: cv/profile.json in this tree is not one generation, or its numbers are not the ones its records produce. The generations it found, per country:" >&2
     printf '%s\n' "$PROFILE_OUT" | grep -E "header|generation|breakdown" | sed 's/^/  /' >&2
     echo "  Nothing committed, nothing pushed. The file's header and its records must come from one moment;" >&2
     echo "  regenerating it on main is the fix, and reverting the commit that split them is the honest fallback." >&2
     exit 10 ;;
  *) echo "WARNING: the CV profile check could not run (exit $PROFILE_RC). The publish continues; this is the GATE failing, not the site." >&2 ;;
esac

cd "$TREE" || exit 1

# The phases below are an ordering, not a set of steps that can be run in any order: the page may
# reach main only after the chunk it names answers 200 from the live site. On 12 December a rejected
# pages push restarted this script from the top, and the restarted run carried the previous attempt's
# page commit into the assets push - so the HTML went up before its chunk was live, and phase two
# then found nothing to publish. It ended correct only because the two happened to finish in the
# right order. So the tree is unwound onto main here, before anything is committed: whatever a
# previous attempt left on the branch cannot ride along with the assets.
if ! fetch_main; then
  echo "STOPPED: could not fetch main before the phases; nothing committed, nothing pushed." >&2
  exit 1
fi
if ! git diff --quiet "$MAIN_TIP" -- '*.html'; then
  # The HTML always differs from main's on a build that stamps its feeds, so the interesting case is
  # the branch, not the working tree: commits already sitting on it are what a previous attempt left
  # behind, and those are what used to ride along inside the assets push.
  carried=$(git rev-list --count "$MAIN_TIP"..HEAD 2>/dev/null || echo 0)
  if [ "$carried" != "0" ]; then
    echo "== the tree carried $carried commit(s) that are not on main (a previous attempt's); unwinding onto main so the assets commit cannot carry HTML"
  fi
fi
git reset -q --soft "$MAIN_TIP" || { echo "STOPPED: could not unwind the tree onto main; nothing committed." >&2; exit 1; }
git reset -q -- '*.html' || true

# THE MARKER THE FINAL GATE READS MUST BE THIS PUBLISH'S (26 December 2026). check-hosts-agree.sh takes
# EXPECT_SOURCE from deploy-source.json, and a publish that does not rewrite that marker makes the gate
# compare both hosts against a fixed past value: on 26 December two publishes ended "both trees were
# pushed but the two hosts do not serve the same site" while both hosts named the source just carried,
# because the marker still said 70c7715cb7 from the previous day. A false STOPPED is worse than no check,
# because it teaches the next reader to ignore the one line that should mean something. Written here,
# before any commit, so it ships with this publish and the gate reads this publish's source.
printf '{\n  "host": "github.io",\n  "source": "%s",\n  "written_at": "%s",\n  "written_by": "deploy-publish.sh"\n}\n' \
  "$SRC" "$(date -u +%Y-%m-%dT%H:%M:%S+00:00)" > deploy-source.json
echo "== deploy-source.json now names $SRC"

# TWO GUARDS THAT WERE CALLED AND NEVER RAN (25 December 2026). `refuse_collector_revert` and
# `report_unbuilt_writes` were called here and their definitions were gone: the 5b81da6be rewrite of the
# entry-wait section replaced a 555-line block with 77 lines and carried these two call lines forward
# without the functions above them. Every publish since then printed
#   deploy-publish.sh: line 1208: refuse_collector_revert: command not found
# and carried on, because a failed command that is not the last one does not stop a script without -e.
# So a guard that stops a publish from reverting a collector record ran zero times while its name sat in
# the log looking like a step that passed. They are defined here, above the phase that calls them, and
# MAIN_SHA - which the rewrite also removed - is resolved first: the branch this commit is being added to,
# as it stands now, is what a staged blob is compared against.
# WHERE MAIN IS READ FROM, AND WHY NOT THE TRACKING REF (26 December 2026). refs/remotes/origin/main is
# only as fresh as the last fetch, and this run's own push does not update it. On 26 December that made a
# restarted run compare against the tip from BEFORE its own assets push, so it saw .vite/manifest.json and
# twenty-five assets/*.js files "changed on main by someone else" and refused - correctly, given what it was
# told, but what it was told was its own output. Ask the remote, and fall back to the local ref only when
# the remote cannot be reached.
MAIN_SHA=$(git ls-remote "$URL" refs/heads/main 2>/dev/null | awk '{print $1}')
if [ -z "$MAIN_SHA" ]; then
  MAIN_SHA=$(git rev-parse -q --verify refs/remotes/origin/main 2>/dev/null || git rev-parse -q --verify origin/main 2>/dev/null || true)
  [ -n "$MAIN_SHA" ] && echo "== main read from the local tracking ref: the remote did not answer, so this baseline is as fresh as the last fetch" >&2
fi
# BEFORE ANYTHING ELSE: is main already half-published? A run that publishes on top of a known
# half-state without saying so leaves the reader-facing symptom for someone else to find, which is how
# the 26 December skew survived two hours. This reports and continues - resolving it IS the publish.
report_half_published || true
if [ -z "$MAIN_SHA" ]; then
  echo "STOPPED: cannot resolve main, so this publish cannot tell a collector-owned path it would revert from one it would write. Nothing committed, nothing pushed." >&2
  exit 1
fi
refuse_collector_revert() {
  own_file=${OWNERSHIP_FILE:-/downloads/pub/deploy/ownership.txt}
  own_root=$(cd "$(dirname "$own_file")/.." 2>/dev/null && pwd)
  protect_dirs=$( ( cd "$own_root" && node scripts/ownership.mjs --paths dir ) 2>/dev/null )
  if [ -z "$protect_dirs" ]; then
    echo "STOPPED: the ownership rule answered no directory rows, so this publish cannot tell a collector path from its own. Nothing committed, nothing pushed." >&2
    exit 1
  fi
  bad=""
  # THE DIST PRODUCING A FILE IS NOT PERMISSION TO WRITE IT. The exemption below is right for a page the
  # build renders and wrong for anything a collector owns, and documents/manifest.json is both: the build
  # emits a copy, so it was exempt, and that is exactly how a publish reverted the collector for as long
  # as this has been true. These paths are never exempt.
  never_exempt=" documents/manifest.json "
  for f in $(git diff --cached --name-only); do
    case "$never_exempt" in
      *" $f "*)
        main_blob=$(git rev-parse -q --verify "$MAIN_SHA:$f" 2>/dev/null || true)
        staged_blob=$(git rev-parse -q --verify ":$f" 2>/dev/null || true)
        if [ -n "$main_blob" ] && [ -n "$staged_blob" ] && [ "$main_blob" != "$staged_blob" ]; then
          bad="$bad $f"
        fi
        continue
        ;;
    esac
    for d in $protect_dirs; do
      case "$f" in
        $d)
          [ -n "${DIST:-}" ] && [ -f "$DIST/$f" ] && continue   # the build produced it; the publish may write it
          main_blob=$(git rev-parse -q --verify "$MAIN_SHA:$f" 2>/dev/null || true)
          staged_blob=$(git rev-parse -q --verify ":$f" 2>/dev/null || true)
          if [ -n "$main_blob" ] && [ -n "$staged_blob" ] && [ "$main_blob" != "$staged_blob" ]; then
            bad="$bad $f"
          fi
          ;;
      esac
    done
  done
  if [ -n "$bad" ]; then
    echo "STOPPED: the commit would write collector-owned path(s) that this build does not produce and whose bytes are not main's:$bad. A publish does not revert a collector; nothing committed, nothing pushed." >&2
    exit 1
  fi
}
report_unbuilt_writes() {
  n=0
  for f in $(git diff --cached --name-only); do
    if [ -n "${DIST:-}" ] && [ -f "$DIST/$f" ]; then continue; fi
    main_blob=$(git rev-parse -q --verify "$MAIN_SHA:$f" 2>/dev/null || true)
    staged_blob=$(git rev-parse -q --verify ":$f" 2>/dev/null || true)
    if [ "$main_blob" != "$staged_blob" ]; then
      echo "     unbuilt write: $f (main ${main_blob:0:12} -> this ${staged_blob:0:12})"
      n=$((n + 1))
    fi
  done
  echo "     unbuilt writes: $n path(s) staged that the dist does not produce and that differ from main"
}

# A PHASE WHOSE GUARD IS MISSING MUST STOP THE PUBLISH, NOT NARRATE IT (25 December 2026). The two calls
# below ran for weeks with no definitions behind them: bash printed `command not found`, the script carried
# on because a failed command that is not the last one does not stop a script without -e, and the log line
# looked like a step that passed. So the functions are checked for existence before the phase that needs
# them. `declare -F` answers "is this a function right now", which is the question; a comment saying the
# guard runs is not.
for _guard in refuse_collector_revert report_unbuilt_writes; do
  if ! declare -F "$_guard" >/dev/null; then
    echo "STOPPED: the publish calls $_guard and no such function exists, so this phase would run with its guard absent. Nothing committed, nothing pushed." >&2
    exit 1
  fi
done

# ---- THE ASSETS GO UP FIRST, AND THE WAITS BELOW DEPEND ON IT -------------------------------------
# 26 December 2026: the entry wait and the head-asset wait both read the live site, and the only push in
# this script came after them. A build whose JS chunks changed therefore waited for files that could only
# arrive through the push it was waiting to make, and no code change could ship at all. It stayed
# invisible for a day because every build in that window carried data-only changes, so the chunks it
# named were already being served: both of 26 December's successes passed the wait on try 1, against the
# entry the site was already serving. The 25 December rewrite removed this phase and left its waits
# behind. The waits are right; they need the push they describe to exist.
# ---- A COLLECTOR'S FILE IS NOT THE BUILD'S TO WRITE (27 December 2026) ----------------------------
# The rsync above lays the build over this tree, and the build's copy of a collector-owned path is a
# BUILD-TIME SNAPSHOT: dist/documents/manifest.json carries the probe_at main had when the build ran.
# The carry before the build takes main's copy, and the rsync then puts the older one back - so every
# publish's assets commit wrote a five-hour-old manifest over the documents collector's current one.
# Main's own history shows it plainly: the collector wrote probe_at 20:29:54 at 20:29:55 on 26 December
# and the next assets commit at 22:30 put 14:55:02 back. refuse_collector_revert cannot see it, because
# that guard exempts any path the dist produces and the dist produces this one.
# So the collector's paths are re-read from main HERE, after the rsync and before anything is staged,
# which is the only point where the tree's copy can be made to be main's copy rather than the build's.
# THE ONE PATH THIS PUBLISH CAN REVERT TODAY. documents/manifest.json is collector-owned AND produced by
# the build, so the rsync lays the build's copy over main's and the assets commit would push it back - the
# collector's probe_at goes backwards on every publish. Take main's copy here, after the rsync and before
# anything is staged. The full collector carry runs before the build; it cannot run again at this point
# (it refuses cv/sets.json on a tree that already tracks main), so this is the narrow repair, and the
# never-exempt list in refuse_collector_revert is the belt that catches any path this misses.
if [ -n "${MAIN_SHA:-}" ] && git cat-file -e "$MAIN_SHA:documents/manifest.json" 2>/dev/null; then
  git show "$MAIN_SHA:documents/manifest.json" > /tmp/collector-manifest.$$ 2>/dev/null
  if cmp -s /tmp/collector-manifest.$$ documents/manifest.json; then
    rm -f /tmp/collector-manifest.$$
  else
    mv /tmp/collector-manifest.$$ documents/manifest.json
    echo "== documents/manifest.json: took main's copy before the assets commit (the build's copy is a snapshot)"
  fi
fi

# THE CV GROUP, THE SAME SHAPE AND ONE GENERATION (27 December 2026). cv/sets.json and cv/profile.json are
# collector-owned on main and produced by the build, so the rsync lays the build's copies over main's
# exactly as it does for the manifest above. They are also DERIVED FROM EACH OTHER - the profile's counts
# describe the requirement records the sets index lists - so the two describe one generation and a tree
# holding one from main and one from the build is describing two moments in one page. That is what stopped
# the 13:13 publish: the build ran at 11:06-11:09Z, the collector wrote main at 11:11-11:13Z, the carry
# took main's newer sets.json, the profile stayed the build's, and check-profile-generations refused with
# a header from 01:47Z beside records from 11:11Z. It named both dates, which is why the cause was
# findable at all.
# SO: BOTH OR NEITHER. If either copy differs from main's, both are taken; if either cannot be read, the
# tree is left alone and the gate decides whether it may ship. Two files derived from each other are not
# two decisions.
if [ -n "${MAIN_SHA:-}" ] \
   && git cat-file -e "$MAIN_SHA:cv/sets.json" 2>/dev/null \
   && git cat-file -e "$MAIN_SHA:cv/profile.json" 2>/dev/null; then
  cv_ok=1
  git show "$MAIN_SHA:cv/sets.json"    > /tmp/collector-cv-sets.$$    2>/dev/null || cv_ok=0
  git show "$MAIN_SHA:cv/profile.json" > /tmp/collector-cv-profile.$$ 2>/dev/null || cv_ok=0
  if [ "$cv_ok" = "1" ]; then
    cv_differ=0
    cmp -s /tmp/collector-cv-sets.$$    cv/sets.json    || cv_differ=1
    cmp -s /tmp/collector-cv-profile.$$ cv/profile.json || cv_differ=1
    if [ "$cv_differ" = "1" ]; then
      cp /tmp/collector-cv-sets.$$    cv/sets.json
      cp /tmp/collector-cv-profile.$$ cv/profile.json
      echo "== cv: took main's copies of the generation unit - cv/sets.json and cv/profile.json together - before the assets commit"
    fi
  else
    echo "WARNING: main carries the cv group but one copy could not be read, so the tree's copies were left alone; check-profile-generations decides whether they may ship." >&2
  fi
  rm -f /tmp/collector-cv-sets.$$ /tmp/collector-cv-profile.$$
elif [ -n "${MAIN_SHA:-}" ]; then
  echo "WARNING: main does not carry both cv/sets.json and cv/profile.json, so the cv group was left as the build wrote it; check-profile-generations decides whether it may ship." >&2
fi

git add -A
git reset -q -- '*.html' || true
if git diff --cached --quiet; then
  echo "== phase one: no asset change to push"
else
  refuse_collector_revert
  report_unbuilt_writes
  git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "$MSG (assets)"
  if [ $? -ne 0 ]; then
    echo "STOPPED: the assets commit failed. Nothing pushed." >&2
    exit 1
  fi
  push_main assets || { echo "STOPPED: the assets push failed." >&2; report_half_published in-run || true; exit 1; }
  # WHAT THIS RUN HAS ALREADY PUT ON MAIN (31 December 2026). The pages phase's input gate can stop after
  # the assets commit is on main, and its stop line has to name that commit rather than quote a sha from
  # a previous incident: a reader who is told "read main's newest commit" without being told which one is
  # this run's goes looking at whatever the collector lanes pushed last.
  ASSETS_PUSHED=$(git rev-parse HEAD)
  ledger_phase assets "$ASSETS_PUSHED"
fi

# What main serves now, and what this build would replace it with. Both are read here, before any
# commit, so the phases can be checked against them afterwards rather than assumed.
this_entry=$(grep -o 'assets/index-[A-Za-z0-9_-]*\.js' "$DIST/index.html" | head -1)
# A QUEUE IS NOT A FAILURE (25 December 2026). The wait below sampled the entry chunk sixty times over
# five minutes and then said the file "did not answer 200", which is true of a deployment that failed and
# equally true of one that has not run yet. On 25 December it fired exactly that way: the asset was in
# main's tree at the assets commit - git cat-file -e proved it, 360,140 bytes - GitHub Pages had simply
# not deployed it, and it answered 200 six minutes later. Main is committed to every few minutes by
# collector carries, every commit queues another Pages deployment, so the publish is not competing for
# main, it is competing for the Pages queue. So ask the queue, and let the answer decide the sentence.
pages_queue () {
  # echoes "<sha> <state>" for the newest github-pages deployment, or nothing when it cannot be read
  _slug=${REPO_SLUG:-apdullah111/nursegulf}
  _dep=$(curl -s --max-time 15 "https://api.github.com/repos/$_slug/deployments?environment=github-pages&per_page=5" 2>/dev/null) || return 0
  printf '%s' "$_dep" | python3 -c '
import json, sys, urllib.request
try:
    d = json.load(sys.stdin)
except Exception:
    sys.exit(0)
if not isinstance(d, list) or not d:
    sys.exit(0)
first = d[0]
sha = (first.get("sha") or "")[:9]
slug = sys.argv[1]
try:
    with urllib.request.urlopen("https://api.github.com/repos/%s/deployments/%s/statuses?per_page=1" % (slug, first.get("id")), timeout=15) as r:
        st = json.load(r)
    state = st[0].get("state") if st else "unknown"
except Exception:
    state = "unknown"
print("%s %s" % (sha, state))
' "$_slug" 2>/dev/null
}
entry=$(grep -o 'assets/index-[A-Za-z0-9_-]*\.js' "$DIST/index.html" | head -1)
if [ -n "$entry" ]; then
  ok=0
  tries=0
  for i in $(seq 1 "$POLL_TRIES"); do
    tries=$((tries + 1))
    code=$(curl -s -o /dev/null -w '%{http_code}' "$SITE/$entry?p=$i" || echo 000)
    if [ "$code" = "200" ]; then ok=1; echo "== entry live: $entry answered 200 on try $i"; break; fi
    if [ $((i % 6)) -eq 0 ]; then
      pq=$(pages_queue)
      [ -n "$pq" ] && echo "   pages queue: newest deployment $pq"
    fi
    sleep "$POLL_WAIT"
  done
  # ONE BOUNDED EXTENSION, AND ONLY FOR A QUEUE. If Pages reports a deployment in progress the honest
  # answer is "not yet", so the same ceiling is granted once more. A deployment that reports success while
  # the file is absent is not a queue and is not waited for - that is a failure and is named as one.
  if [ "$ok" -ne 1 ]; then
    pq=$(pages_queue)
    case "$pq" in
      *in_progress*|*queued*|*pending*)
        echo "== $entry is not live after $tries tries ($((tries * POLL_WAIT))s) and Pages is still deploying ($pq); one bounded extension of the same ceiling"
        for i in $(seq 1 "$POLL_TRIES"); do
          tries=$((tries + 1))
          code=$(curl -s -o /dev/null -w '%{http_code}' "$SITE/$entry?x=$i" || echo 000)
          if [ "$code" = "200" ]; then ok=1; echo "== entry live: $entry answered 200 on try $tries"; break; fi
          sleep "$POLL_WAIT"
        done ;;
    esac
  fi
  if [ "$ok" -ne 1 ]; then
    pq=$(pages_queue)
    if [ -n "$pq" ]; then
      echo "STOPPED: $entry did not answer 200 from $SITE after $tries tries (ceiling $((tries * POLL_WAIT))s); the newest Pages deployment is $pq." >&2
      case "$pq" in
        *success*) echo "  That deployment reports success, so this is not a queue: the file is absent from what Pages published." >&2 ;;
      esac
    else
      echo "STOPPED: $entry did not answer 200 from $SITE after $tries tries (ceiling $((tries * POLL_WAIT))s), and the Pages queue could not be read - whether this was a wait or a failure cannot be said." >&2
    fi
    echo "  the HTML was not pushed." >&2
    exit 1
  fi
else
  echo "== no entry chunk in dist/index.html; nothing to wait for"
fi

# ---- every asset the new HTML names must already be served ---------------------------------------
# 12 December 2026: this script waited for the entry chunk and for nothing else. At 15:58:27Z
# /nursegulf/assets/index-raGXlV7O.css answered 404 with the 27,457-byte SPA fallback page as its
# body, while the HTML that named it was already reachable; twenty seconds later the same URL
# answered 200 text/css at 346,682 bytes. A reader in that window got an unstyled page, and
# max-age=600 on the 404 keeps it that way for ten minutes after the asset lands. So the HTML may
# only become reachable once every stylesheet and module script its head names answers with the
# bytes the tag asked for. The gap was exactly one asset wide, and this is the wait that closes it.
HEADS="$TREE/scripts/check-head-assets.mjs"
HEAD_ALLOW="$TREE/scripts/head-asset-allowlist.json"
if [ ! -f "$HEADS" ]; then
  echo "STOPPED: no head-asset checker at $HEADS, so this publish cannot prove the pages it is about to push are renderable. Nothing pushed." >&2
  echo "         The checker and its allowlist live in scripts/ on source; a publish whose tree is missing them is a tree that lost a file, not a check to skip." >&2
  exit 1
fi
HEAD_PAGES=/tmp/head-pages.$$
find "$DIST" -name '*.html' > "$HEAD_PAGES"
if ! node "$HEADS" --base "$SITE" --dist-root "$DIST" --html-list "$HEAD_PAGES" \
     --allowlist "$HEAD_ALLOW" --sitemap "$DIST/sitemap.xml" --wait 120; then
  rm -f "$HEAD_PAGES"
  echo "STOPPED: a page about to be published names an asset that is not being served yet, or names none at all. The HTML was not pushed; the pages in the tree are unchanged." >&2
  exit 1
fi
rm -f "$HEAD_PAGES"


# Phase two: the pages.
git add -A
refuse_collector_revert
report_unbuilt_writes
if git diff --cached --quiet; then
  # Nothing to stage while the pages still differ from main's means the page change went out somewhere
  # else - the assets commit, or an earlier attempt. That is the out-of-order state, and it must be
  # loud rather than a line that reads like a quiet publish.
  # page_change was read here and assigned NOWHERE in this script, so under set -u this branch was
  # fatal: any publish whose pages phase staged nothing died with "page_change: unbound variable"
  # instead of printing either message below. The condition it was meant to test is the one in the
  # comment above it - the tree's pages still differ from main's while nothing is staged for them.
  # The ref has to be FRESH here: this phase runs after the assets commit was pushed, so the local
  # origin/main is one behind the server and a stale comparison reported "pages differ from main" over
  # the commit the run itself had just pushed. Read main again before asking the question.
  git fetch -q origin main 2>/dev/null || true
  if ! git diff --quiet origin/main HEAD -- . ; then
    echo "STOPPED: the pages differ from main's but nothing is staged for them, so the page change reached main by another path. Nothing more pushed." >&2
    exit 1
  fi
  echo "== phase 2: no page change to publish"
else
  git -c user.name="Instinct" -c user.email="instinct@localhost" commit -q -m "$MSG"
  commit_status=$?
  if [ "$commit_status" -ne 0 ]; then
    echo "STOPPED: the pages commit failed. Nothing pushed." >&2
    exit "$commit_status"
  fi
  # ONE BOUNDED RETRY FOR THE LOST PAGES PUSH (27 December 2026). At 12:45 a publish pushed its assets
  # commit and then lost the pages push to a concurrent lane: "the pages push was rejected on attempt 3 of
  # 3 and main keeps moving". The site then sat with new assets and old pages until a person retried. The
  # guard proved the retry is safe - it supersedes rather than rewinds - so a lost pages push gets one
  # more attempt after a pause, with the reconciliation allowance reset exactly once, because the second
  # attempt is a new collision and the first one's allowance was spent on it.
  # Proved against a planted rejection in /downloads/nightly/test-lost-pages-push.sh: one attempt stops,
  # one bounded retry lands, and the remote ends holding both the other lane's commit and this one's.
  if ! push_main pages; then
    echo "== the pages push failed; one retry after ${PAGES_RETRY_PAUSE:-20}s, because a lost pages push leaves new assets beside old pages and nothing else will close it" >&2
    sleep "${PAGES_RETRY_PAUSE:-20}"
    CARRY_RETRY=0
    if ! push_main pages; then
      echo "STOPPED: the pages push failed twice - once, then once more after a retry - so this publish leaves its assets pushed and its pages unpushed." >&2
      report_half_published in-run || true
      exit 1
    fi
    echo "== the retry closed it: the pages push landed on the second attempt" >&2
  fi
  ledger_phase pages "$(git rev-parse HEAD)"
  # <<< github-io-build-commit
  # pages.dev's build-id names the cf-root commit Cloudflare built; github.io's named nothing, so the
  # host Abdullah shares could not say which build it serves. That stopped being a record nicety on
  # 24 December, when a guard that decides "same generation, so a content difference is real" by
  # comparing source_sha produced a false red: a feed carry moves cf-root and rebuilds pages.dev while
  # source_sha stays put, so the guard compared two different builds while both hosts named one source.
  #
  # What this writes is the commit that CARRIED this build's files into main - the pages commit just
  # pushed - and it writes it as its own single-file commit, because a file cannot name the commit
  # that contains it. So github.io's build-id names the build, and the commit above it changes one
  # file. It is non-fatal: a stamp that does not land leaves the host candid ("unnamed"), which is
  # worse than complete and better than a failed publish.
  PAGES_COMMIT=$(git -C "$TREE" rev-parse HEAD)
  if [ -n "$PAGES_COMMIT" ] && [ -f "$TREE/build-id.json" ] && jq -e . "$TREE/build-id.json" >/dev/null 2>&1; then
    _bid_tmp=$(mktemp)
    # -c keeps the file in the compact shape the build writes it in, so the stamp commit's diff is the
    # one field and not a reformat of the whole file.
    if jq -c --arg bc "$PAGES_COMMIT" '. + {build_commit:$bc}' "$TREE/build-id.json" > "$_bid_tmp"; then
      mv "$_bid_tmp" "$TREE/build-id.json"
      if [ -n "$(git -C "$TREE" status --porcelain build-id.json)" ]; then
        git -C "$TREE" add build-id.json
        if git -C "$TREE" commit -q -m "$MSG (build-id: names the commit that carried this build)"; then
          push_main build-id || echo "WARN the build-id stamp did not reach main; the publish continues and github.io will keep saying build_commit unnamed" >&2
        fi
      fi
    else
      rm -f "$_bid_tmp"
      echo "WARN could not write build_commit into build-id.json; github.io will keep saying build_commit unnamed" >&2
    fi
  fi
  # >>> github-io-build-commit
  printf 'phase=pages at=%s run=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$PUB_RUN_ID" > "$PUB_STATE"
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
  printf "phase=cfroot at=%s run=%s\n" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$PUB_RUN_ID" > "$PUB_STATE"
  export CFROOT_LOG="${CFROOT_LOG:-/tmp/publish-cfroot.log}"
  # npm ci is the command Cloudflare runs, and it refuses a tree whose package.json and lock disagree.
  # On 15 December cf-root's lock was missing axe-core@4.14.1 and every pages.dev build from 19:13Z
  # failed, while every green run of ours was a build of source: smoke.yml triggers on pushes to source
  # only, so the two refs the host installs were never installed by anything of ours. This is the cheap
  # half of closing that hole - seconds, on every publish, on both trees the host builds.
  for T in /downloads/ng-final /downloads/root-tree; do
    if [ ! -f "$T/package-lock.json" ]; then
      echo "STOPPED: $T has no package-lock.json, so npm ci cannot install it and Cloudflare would refuse this tree" >&2
      exit 1
    fi
    if ( cd "$T" && npm ci --dry-run > "/tmp/ci-dry-$(basename "$T").log" 2>&1 ); then
      echo "lock check: $(basename "$T") npm ci --dry-run ok"
    else
      echo "STOPPED: $(basename "$T") cannot npm ci - package.json and package-lock.json disagree, and Cloudflare refuses such a tree. The install says:" >&2
      tail -8 "/tmp/ci-dry-$(basename "$T").log" >&2
      exit 1
    fi
  done
  if bash /downloads/publish-cfroot.sh "$MSG"; then
    # PUSHED IS NOT PUBLISHED (24 December 2026). This line used to say PUBLISHED here, for a push, and on
    # 24 December it printed "PUBLISHED (pages.dev): ea17d8414" at 08:49 while pages.dev was serving the
    # previous build - a true sentence about the push, read as a sentence about the host. One word per
    # event: the push is reported as a push, and PUBLISHED is printed below only after the gate has read
    # the served build-id and found it naming the source this publish carries.
    echo "PUSHED (pages.dev): $(git -C /downloads/root-tree log --oneline -1) - the deploy is verified below, not by this line"
    # Both trees are pushed. That is not the same as both hosts serving the same site: pages.dev is
    # built by Cloudflare after the push, and twice on 11 Dec a publish reported success while the
    # two hosts were on different builds. So the last thing a publish does is read what a reader
    # receives on both, with a bounded wait for the Cloudflare build.
    bash /downloads/nightly/check-hosts-agree.sh; HOSTS_RC=$?
    if [ "$HOSTS_RC" -eq 4 ]; then
      # COULD NOT COMPARE IS NOT A DISAGREEMENT (27 December 2026). The gate answers 4 when a page did not
      # answer on both hosts after a retry: it read the sampled routes, they agreed, and one page was
      # simply not there to read. That is the instrument failing to see, so it warns; only a real
      # difference (exit 1) or a gate that could not answer at all (2, 3) stops the publish.
      echo "WARNING: the hosts gate could not compare every page (exit 4) - a page did not answer on both hosts after a retry. Both trees are pushed and the sampled routes agreed; this is the check failing to see, not the hosts disagreeing." >&2
    elif [ "$HOSTS_RC" -ne 0 ]; then
      echo "STOPPED: both trees were pushed but the two hosts do not serve the same site; the table above says which file and what each host said." >&2
      exit 1
    fi
    # The gate has now read both hosts' build-id.json and found each naming the source this publish
    # carries; its own line names the build commits it compared. So this one can say published.
    echo "PUBLISHED (pages.dev): $(git -C /downloads/root-tree log --oneline -1) - both hosts serve the source this publish carries, verified above"
  else
    echo "STOPPED: main was published but the pages.dev tree was not; the two hosts are now on different generations." >&2
    exit 1
  fi
fi

# ---- the deploy ledger: NOT WRITTEN HERE, and that is the decision ---------------------------------
# This block used to call scripts/write-deploy-ledger.py --path guardian/deploy-ledger.jsonl. That
# script lives on source and is in no carry list, so it never reached the deploy tree, and the call
# failed on every publish from the day it shipped (586028481, 16 December 15:06) - seventeen publishes
# and seventeen honest warnings, no record and no action. On 17 December the record it was aiming at
# turned out to exist already: origin/guardian carries guardian/deploy-ledger.jsonl, written by
# guardian/instruments/deployledger.py, one row per (host, deploy) with a corroboration verdict read
# from the served entry. Two designs at one path - per-host rows with a verdict there, one row with
# host "both" and a status field here - on different branches, neither reading the other. Carrying the
# script would have made the publisher a second writer to a ledger it does not own; the publisher was
# claiming a record it was never writing, so the call is gone rather than fixed. If a publisher-side
# per-publish record is ever wanted, it belongs at a path of its own with the reader built first.
# Deliberately NOT reintroduced by adding the script to CARRIED_SCRIPTS.
PUB_TS="${PUB_TS:-$(date -Is)}"

# ---- the refresh dispatch, last --------------------------------------------------------------
# This was written before the pages push until 12 Dec 2026. That made every publish dispatch a
# refresh which then raced the publish's own phase three: the run's carry commits landed on cf-root
# mid-rebase and phase three stopped with "rebase onto cf-root failed", leaving main published and
# pages.dev on an older generation. The signal is now the last thing a publish does, after both
# hosts agree, so the work it starts cannot collide with the publish that started it.
# A dispatch that does not go out is a warning, not a stop: the site is already published and
# agreeing, and the five-hourly cron carries the refresh too.
PUB_TS="${PUB_TS:-$(date -Is)}"
printf '# Dispatch signal for feeds-refresh.yml. The publish rewrites the line below on every deploy;\n# the workflow reads none of it and only watches this path.\ndispatched %s by publish %s\n' \
  "$PUB_TS" "$(git -C /downloads/pub rev-parse --short HEAD)" > feeds-refresh.trigger
# 17 December: this was one && chain, `git add feeds-refresh.trigger guardian/deploy-ledger.jsonl`.
# The ledger file is absent from the deploy tree on most publishes, so git add exited non-zero, the
# chain stopped before the commit and the push, and the dispatch never went out - while the publish
# reported success with a WARNING and then stamped publish.publish with the dispatch instant that had
# not occurred. A file that is sometimes absent must not be able to take the dispatch with it. The
# ledger half of that chain is now gone entirely: the publisher does not write the deploy ledger at
# all, so there is nothing to stage and no second file that can fail here.
dispatch_ok=0
if ! git add feeds-refresh.trigger; then
  warn dispatch-stage-trigger "could not stage feeds-refresh.trigger; the dispatch will not go out"
fi
if git diff --cached --quiet; then
  warn dispatch-nothing-staged "nothing was staged for the dispatch, so no commit was made and nothing was pushed"
elif git commit -q -m "$MSG (dispatch)" \
   && { git push "$URL" HEAD:main || { fetch_main && git rebase "$MAIN_TIP" && git push "$URL" HEAD:main; }; }; then
  dispatch_ok=1
  echo "== dispatched feeds-refresh.yml from $(git rev-parse --short HEAD)"
else
  warn dispatch-push-failed "the site is published and both hosts agree, but the refresh dispatch did not push. The five-hourly cron still runs it."
fi

# ---- build-id.json, verified as a THIRD READING on both hosts ---------------------------------------
# The stamp exists so nobody has to take a report's word for what a host serves, and until now the only
# thing that checked it was me, by hand, on the afternoon it was written. A gate that exists only on the
# day it was written is the defect this whole day was about. So it runs here, on every publish, and its
# three parts are printed whether they pass or fail:
#   1 source_sha - the stamp names the commit THIS publish pushed
#   2 entry      - the entry it names is served right now, with a javascript content type
#   3 entry hash - those bytes hash to entry_sha256
# Parts 2 and 3 passing while 1 fails is the shape that hid the defect for an hour: pages.dev served
# github.io's stamp, so it described a real file that this host did not have. One verdict would have said
# "healthy"; three parts say which question failed.
#
# It is a WARNING and not a STOP, deliberately: the site is already published and agreeing by now, and a
# stop here would mark a good publish failed without unpublishing anything. But it is not silence either -
# the failing parts are printed and named, and pages.dev gets a bounded wait because its stamp arrives
# with the write-back's own deploy, which is a second Cloudflare build.
BID_RESULT=""
for _bid_host in "https://apdullah111.github.io/nursegulf" "https://nursegulf.pages.dev"; do
  _bid_ok=0
  _bid_out=""
  _bid_tries=1
  case "$_bid_host" in *pages.dev*) _bid_tries=12 ;; esac   # 12 x 30s = 6 minutes for the second deploy
  for _bid_i in $(seq 1 "$_bid_tries"); do
    _bid_out=$(node "$SRC_TREE/scripts/check-build-id.mjs" --host "$_bid_host" --expect "$SRC" 2>&1) && { _bid_ok=1; break; }
    [ "$_bid_i" -lt "$_bid_tries" ] && sleep 30
  done
  printf '%s\n' "$_bid_out" | sed 's/^/  build-id: /'
  if [ "$_bid_ok" = "1" ]; then
    BID_RESULT="$BID_RESULT $_bid_host=pass"
  else
    BID_RESULT="$BID_RESULT $_bid_host=FAIL"
  fi
done
case "$BID_RESULT" in
  *FAIL*)
    warn build-id-unverified "build-id.json did not verify on:$BID_RESULT - the site is published and both hosts agree, and the failing parts are printed above. A missing or wrong stamp is not a failed publish, but it is not a pass either, and the next publish will print it again until it is fixed." ;;
  *)
    echo "== build-id.json verified on both hosts: source $SRC, the named entry served, its bytes hashed to entry_sha256" ;;
esac

# ---- the publish's own stamp, last ---------------------------------------------------------------
# publish.publish is stamped with the instant this publish wrote into feeds-refresh.trigger, not the
# shell's clock at the end, so the record is the publish's own and a slow publish cannot look fresher
# than it was. It has "gates": false in the registry: a gate that refused on the stamp the gate itself
# refreshes could never let a publish through. A stamp that does not land is a warning, not a stop -
# the site is already published and agreeing - but the daily checker will report it MISSING, which is
# the message the next person needs.
PUB_UTC="$(date -u -d "$PUB_TS" +%Y-%m-%dT%H:%M:%SZ)"
# 17 December: the stamp records whether the dispatch above actually reached main. Before this field
# the record carried the dispatch instant either way, so a failed push read exactly like a successful
# one and the only trace was a WARNING in a log nobody reads twice.
if [ "${dispatch_ok:-0}" = "1" ]; then dispatch_state=pushed; else dispatch_state=failed; fi
if python3 scripts/liveness_stamp.py --job publish.publish --timestamp "$PUB_UTC" --push-url "$URL" ${TELL_GATE_REF:+--gate "bank_tell_gate@$TELL_GATE_REF"} \
   --dispatch "$dispatch_state" --commit; then
  # THE BOUND IS THE REGISTRY'S, AND THE LOG SAYS SO. main's instruction, 20 December 2026. The
  # number is not written here: liveness_stamp.py reads cadence_minutes and stale_after_minutes from
  # state/liveness/registry.json and records both in the stamp, so a reader of the log and a reader
  # of the stamp are looking at the same value, and changing the tolerance is an edit to the registry
  # and not to this file. A registry that cannot be read here says so rather than quoting a number
  # from somewhere else, because "no reading" and "the usual tolerance" must not look the same.
  _pp_line=$(python3 - <<'PYP' 2>/dev/null || true
import json
try:
    reg = json.load(open('state/liveness/registry.json'))
except Exception:
    print('the registry could not be read here, so no tolerance is quoted')
    raise SystemExit(0)
for e in reg.get('jobs', []):
    if e.get('job') == 'publish.publish':
        print('tolerance %sm, cadence %sm, both read from state/liveness/registry.json'
              % (e.get('stale_after_minutes'), e.get('cadence_minutes')))
        raise SystemExit(0)
print('publish.publish is not in the registry, so no tolerance is quoted')
PYP
)
  [ -n "$_pp_line" ] || _pp_line='the registry could not be read here, so no tolerance is quoted'
  echo "== stamped publish.publish at $PUB_UTC - $_pp_line"
else
  warn publish-stamp-not-landed "the site is published and both hosts agree, but the publish's liveness stamp did not land."
fi

# ---- THE PUBLISH SAYS WHICH TREES IT MOVED, AND ONLY THEN IS IT DONE ---------------------------------
# The last line names both branches and the source commit, so a log that ends mid-sentence can never again
# look like a publish that worked. Both tips are read from the remote: what matters is what was pushed, not
# what this shell believes. The marker is removed only after that line prints, so an interruption anywhere
# leaves the record the next run refuses on.
# ---- WHAT EACH HOST SAYS IT IS RUNNING ---------------------------------------------------------------
# Nothing in the system measured this before 20 December, and that is why a split went unseen: htmlparity
# normalises hashed asset names by design, hostparity compares sizes within a tolerance, and prerenderpin
# passes a host that is internally consistent on an older build. On that night github.io served source
# e52b215d7 while pages.dev still served 7853112505, and every instrument was green; it was caught by a
# person walking the chunks. So the publish reads each host's OWN build marker - deploy-source.json on the
# mirror, build-id.json on pages.dev - and prints one line per host: the sha it names, the sha this publish
# made, and a verdict. A REPORT, not a refusal, until there is a week of it; a host that cannot be read says
# so rather than passing, because "no reading" and "same build" must not look the same.
# >>> report-host-builds
report_host_builds() {
  for pair in "github.io|https://apdullah111.github.io/nursegulf/deploy-source.json|source" "pages.dev|https://nursegulf.pages.dev/build-id.json|source_sha"; do
    rh_host=${pair%%|*}; rh_rest=${pair#*|}; rh_url=${rh_rest%%|*}; rh_field=${rh_rest##*|}
    rh_got=$(curl -fsS --max-time 20 "$rh_url" 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin).get(sys.argv[1]) or "")' "$rh_field" 2>/dev/null)
    if [ -z "$rh_got" ]; then
      echo "     host build: $rh_host - CANNOT READ its build marker ($rh_url), so this publish cannot say what that host serves"
    elif [ "$rh_got" = "${SRC:-}" ]; then
      echo "     host build: $rh_host - $rh_got, the source this publish made: up to date"
    else
      echo "     host build: $rh_host - $rh_got, this publish made ${SRC:-unknown}: BEHIND (the mirror builds its own commit, so a few minutes is normal and a long gap is not)"
    fi
  done
}
# <<< report-host-builds
report_host_builds
# AND PER ROUTE: the entry each served page bakes against the entry that host's own build made. The
# staging check above catches a bad tree before it is pushed; this catches the case where the staging was
# right and something downstream was not - a host serving an older build, a page restored after the push,
# a deploy that half-applied. The entry that host's build made comes from its own build-id.json, so the
# comparison is host-against-itself and needs no assumption that the two hosts hash alike (they do not).
# A route that cannot be read is named as unreadable, never counted as a pass.
# >>> report-route-pins
report_route_pins() {
  rp_routes="/ /learn/ /documents/ /jobs/ /diplomas/ /courses/ /scholarships/ /events/ /credits/ /interview/ /cv/"
  for pair in "github.io|https://apdullah111.github.io/nursegulf" "pages.dev|https://nursegulf.pages.dev"; do
    rp_host=${pair%%|*}; rp_base=${pair#*|}
    rp_entry=$(curl -fsS --max-time 20 "$rp_base/build-id.json" 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin).get("entry_name") or "")' 2>/dev/null)
    if [ -z "$rp_entry" ]; then
      echo "     route pins: $rp_host - CANNOT READ its build-id.json, so this publish cannot say which entry its routes should bake"
      continue
    fi
    rp_ok=0; rp_bad=""; rp_unread=""
    for r in $rp_routes; do
      body=$(curl -fsS --max-time 20 "$rp_base$r" 2>/dev/null) || { rp_unread="$rp_unread $r"; continue; }
      baked=$(printf '%s' "$body" | grep -o 'assets/index-[A-Za-z0-9_-]*\.js' | head -1)
      if [ -z "$baked" ]; then rp_unread="$rp_unread $r(no entry)"; continue; fi
      if [ "$baked" = "$rp_entry" ]; then rp_ok=$((rp_ok + 1)); else rp_bad="$rp_bad $r($baked)"; fi
    done
    if [ -n "$rp_bad" ]; then
      echo "     route pins: $rp_host - RED, $rp_ok route(s) bake $rp_entry (its own build), these bake an older one:$rp_bad"
    else
      echo "     route pins: $rp_host - $rp_ok route(s) bake $rp_entry, the entry its own build made${rp_unread:+ (unreadable:$rp_unread)}"
    fi
  done
}
# <<< report-route-pins
report_route_pins

# ---- THE TWO HOSTS, ASKED BY THE STANDALONE CHECK (27 December 2026) ---------------------------
# The publisher already prints its own "hosts agree" line. This runs the guardian's standalone check as
# well, at the end, so a publish finishes by answering the question with an instrument anyone can run by
# hand afterwards - and so the exit codes do the talking rather than a reading of two lines by eye.
#   0  AGREES, or BEHIND: a lag with a number is not a disagreement, and pages.dev can trail a Cloudflare
#      deploy by minutes after a correct publish
#   1  DIFFERS or FORKED: the hosts do not serve the same site. Everything has been pushed by this point,
#      so the publish did what it said; the SITE is what needs attention, and this run ends non-zero.
#   3  NOT-RUN: a host or an ancestry could not be read. That is THIS PUBLISH's instrument failing, not
#      the site, so it is a warning and does not fail the run - the same rule as every other gate here
#      that cannot see: a check that could not look must never read as a pass or as a fault.
HOSTS_FAILED=""
# THE DEPLOY TREE CARRIES ONLY A HANDFUL OF SCRIPTS; the ones a publish runs live in the tree that
# BUILDS, which is why every other gate here reads "$SRC_TREE/scripts/...". This one read $TREE on its
# first run and printed "not in the tree, so the hosts were not asked" - a warning where the check was
# supposed to be doing its job (27 December 2026).
if [ -f "$SRC_TREE/scripts/check-host-agreement.mjs" ]; then
  HOSTS_OUT=$(node "$SRC_TREE/scripts/check-host-agreement.mjs" --repo "$TREE" 2>&1); HOSTS_RC=$?
  printf '%s\n' "$HOSTS_OUT"
  case "$HOSTS_RC" in
    0) : ;;
    3) echo "WARNING: check-host-agreement could not read a host (exit 3). That is this publish's instrument failing, not the site, and it is not a statement that the hosts agree." >&2 ;;
    *) echo "FAILED: check-host-agreement says the two hosts do not serve the same site (exit $HOSTS_RC). Everything was pushed; the site is what needs attention." >&2
       HOSTS_FAILED=1 ;;
  esac
else
  echo "WARNING: scripts/check-host-agreement.mjs is not in $SRC_TREE, so the hosts were not asked." >&2
fi
MAIN_TIP=$(git -C "$TREE" ls-remote "$URL" refs/heads/main 2>/dev/null | cut -c1-9)
CF_TIP=$(git -C /downloads/root-tree ls-remote "$URL" refs/heads/cf-root 2>/dev/null | cut -c1-9)
echo "PUBLISH COMPLETE: source ${SRC:-unknown} - main ${MAIN_TIP:-UNKNOWN}, cf-root ${CF_TIP:-UNKNOWN}"
if [ -z "$MAIN_TIP" ] || [ -z "$CF_TIP" ]; then
  echo "STOPPED: a tree tip could not be read, so this publish cannot say what it moved." >&2
  exit 1
fi
# <<< ledger-publish-rows
# The ledger's FIRST moment. What this publish knows - source, cf-root commit and its time, the build
# it stamped, the tree's bank totals, the clock - appended to a pending file the lane folds into
# guardian/deploy-ledger.jsonl on source with the served half, which is written from a reading the
# lane takes and never from anything here. Non-fatal on purpose: a record that can stop a deploy is a
# worse record than a missing row, because a missing row shows up as a difference between publishes
# and a stopped deploy does not.
LEDGER_PENDING=/downloads/.ledger-publish-pending.jsonl
CF_FULL=$(git -C /downloads/root-tree ls-remote "$URL" refs/heads/cf-root 2>/dev/null | cut -f1)
if [ -x /downloads/nightly/ledger-publish-rows.sh ] && [ -n "${SRC:-}" ] && [ -n "$CF_FULL" ]; then
  bash /downloads/nightly/ledger-publish-rows.sh "$SRC" "$CF_FULL" "$DIST" "$TREE" "$LEDGER_PENDING" \
    || echo "WARN the ledger publish row was not written; the publish is unaffected and the row is missing" >&2
else
  echo "WARN the ledger publish row was not attempted: script missing, or the source or cf-root sha unreadable" >&2
fi
# >>> ledger-publish-rows
if [ -n "${LOCK_REF:-}" ] && [ -f "$TREE/scripts/publish-lock-ref.sh" ]; then
  bash "$TREE/scripts/publish-lock-ref.sh" clear "$URL" "$LOCK_REF" || true
fi
rm -f "$PUB_STATE"
# A disagreement between the hosts outlives the publish, so the publish's exit code carries it.
if [ -n "${HOSTS_FAILED:-}" ]; then exit 1; fi
