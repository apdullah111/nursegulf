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
# The liveness gate does not run here, and that is deliberate rather than an oversight. In a normal
# publish the gate runs once, first, inside deploy-publish.sh, and a refusal there stops everything -
# nothing built, nothing pushed - so this half is never reached with a generation the gate would have
# refused. What makes it deliberate is the exception: this script can also be run on its own, and
# that path does not run the gate at all. Running it standalone therefore publishes pages.dev for
# whatever the tree holds, judged by nothing. It is used for one thing, writing back the pages.dev
# record when a publish was interrupted before this half, and in that use the github.io half has
# already passed the gate for the same generation. Anything else wants a full publish instead.
#
# Never exercise this against cf-root to see what it does. A check that a run would be a no-op, or
# that a change builds, runs on a scratch branch or on a copy of the tree; only a real carry touches
# the branch Cloudflare builds.
set -uo pipefail
MSG=${1:?commit message}
PUB=${PUB:-/downloads/pub}
RT=${RT:-/downloads/root-tree}
LOG=${CFROOT_LOG:-/tmp/publish-cfroot.log}
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
: > "$LOG"

# Two publishers on one branch is how a tree ends up with a commit nobody can explain. On 14 December
# a second copy of this script was started while the first was building: both synced the same tree and
# both built it, and only luck stopped one of them committing on top of the other. The lock is taken
# before anything touches the tree and released however this exits.
LOCK=${CFROOT_LOCK:-/tmp/publish-cfroot.lock}
exec 9>"$LOCK"
if ! flock -n 9; then
  echo "STOPPED: another publish-cfroot.sh already holds $LOCK. Nothing was touched." >&2
  exit 1
fi

# THE LOCK FILE IS REMOVED BY THE RUN THAT HOLDS IT (1 January 2027). The comment above says the lock "is
# released however this exits", and flock does release the kernel lock - but the 0-byte file stays, and
# every floor reads a file younger than 1800s as a LIVE publish. On 1 January a publish that completed at
# 17:32 left this file (17:26) and /tmp/nursegulf-publish.lock (17:25) behind, and each floor in the next
# half hour waited up to 900s for a publish that had already finished. Removal is guarded by the inode
# this run opened, so a path another run has since recreated is left alone.
CFROOT_LOCK_OWN_INODE=$(stat -Lc %i /proc/$$/fd/9 2>/dev/null || true)
_cfroot_cleanup() {
  if [ -n "${CFROOT_LOCK_OWN_INODE:-}" ] && [ "$(stat -c %i "$LOCK" 2>/dev/null || true)" = "$CFROOT_LOCK_OWN_INODE" ]; then
    rm -f "$LOCK"
  fi
  return 0
}
trap '_cfroot_cleanup' EXIT
trap '_cfroot_cleanup; exit 143' TERM
trap '_cfroot_cleanup; exit 130' INT

# THE HALF MUST BE THE SAME GENERATION THE OTHER HALF ALREADY SERVES (30 December 2026).
# This script can run on its own, and on 30 December it did: pages.dev was published at 11:52 from a
# tree a generation behind github.io, so the two hosts served different snapshots and the cross-host
# check called it green - two hosts agreeing with each other while neither agreed with itself. The
# premise of a standalone run is stated above, that the github.io half has already passed the gate for
# the same generation, and nothing enforced it. This enforces it: the source this tree holds must be
# the source main's build-id names, or the run stops before it builds anything.
SRC_NOW=$(git -C "$PUB" rev-parse HEAD 2>/dev/null || true)
MAIN_SRC=""
if git -C "$RT" fetch -q origin "+refs/heads/main:refs/remotes/origin/main" 2>/dev/null; then
  MAIN_SRC=$(git -C "$RT" show origin/main:build-id.json 2>/dev/null | python3 -c 'import json,sys;print(json.load(sys.stdin).get("source_sha",""))' 2>/dev/null || true)
fi
if [ -z "$MAIN_SRC" ]; then
  echo "STOPPED: main's build-id could not be read, so whether this half matches the generation github.io serves cannot be answered. Nothing was built or committed." >&2
  exit 1
fi
if [ -n "$SRC_NOW" ] && [ "$MAIN_SRC" != "$SRC_NOW" ]; then
  echo "STOPPED: this tree holds source ${SRC_NOW:0:10} and github.io serves a build of source ${MAIN_SRC:0:10}. Publishing this half now would put the two hosts on different generations - the split this script exists to prevent. Run a full publish instead." >&2
  exit 1
fi
echo "== half-leg guard: this tree is source ${SRC_NOW:0:10} and github.io serves a build of the same, so the halves match"


step() { printf '%s\n' "== $*" >> "$LOG"; }

# THE FAST-FORWARD COMES FIRST, BEFORE ANYTHING WRITES TO THE TREE.
# Until 19 December this ran after the sync step, and the sync writes source's files into the tree -
# so the tree was dirty by construction and the fast-forward failed whenever a synced file differed
# between the tree's HEAD and cf-root's tip. The refusal said "the tree carries local changes" and
# the changes were the publisher's own: on 19 December src/ItemView.tsx in the root tree was
# byte-identical to origin/source. Ordering it this way makes that stop impossible rather than
# merely clearer, and a real local edit still refuses with every path named.
cd "$RT" || { echo "STOPPED: cannot enter the root tree at $RT. Nothing was touched." >&2; exit 1; }
# The tree must be ON the cf-root tip before it builds. Until 16 December this script built whatever
# state /downloads/root-tree happened to be in, so a publish that followed a jobs-lane push to cf-root
# carried the new index into a tree whose twenty country files were still a generation behind, and the
# root build refused it. That was all three partial publishes on 16 December: github.io moved,
# pages.dev did not, and each time a person fast-forwarded the tree by hand and re-ran. Bring the tree
# to origin/cf-root first, and stop rather than build a tree that cannot be brought there - a stale
# build tree is not a build to publish.
echo "== bringing the root tree to the cf-root tip"
export GIT_SSH_COMMAND="${GIT_SSH_COMMAND:-ssh -i $HOME/.ssh/nursegulf_pages -o IdentitiesOnly=yes -o StrictHostKeyChecking=no}"
if ! git -C "$RT" fetch -q git@github.com:apdullah111/nursegulf.git +refs/heads/cf-root:refs/remotes/origin/cf-root >> "$LOG" 2>&1; then
  echo "STOPPED: the root tree could not fetch cf-root, so it cannot be shown to be on the tip" >&2
  exit 1
fi
_rt_head=$(git -C "$RT" rev-parse HEAD)
_rt_tip=$(git -C "$RT" rev-parse refs/remotes/origin/cf-root)
if [ "$_rt_head" = "$_rt_tip" ]; then
  echo "root tree already at cf-root ${_rt_head:0:10}"
elif git -C "$RT" merge --ff-only refs/remotes/origin/cf-root >> "$LOG" 2>&1; then
  echo "root tree fast-forwarded ${_rt_head:0:10} -> $(git -C "$RT" rev-parse --short=10 HEAD)"
else
  # NAME THEM. On 19 December this stop said only "the tree carries local changes" and the five lines
  # it printed were not enough to tell a collector-owned file from a hand edit; the tree was reconciled
  # by hand and nothing was added to stop the same stop happening again. The list below is the whole
  # answer to "which files", split into the two classes that need different handling: a tracked file
  # the build owns, and anything untracked, which no build will ever overwrite.
  _rt_mod=$(git -C "$RT" status --porcelain | grep -c '^ M\|^M ' || true)
  _rt_unt=$(git -C "$RT" status --porcelain | grep -c '^??' || true)
  _rt_all=$(git -C "$RT" status --porcelain | wc -l | tr -d ' ')
  echo "STOPPED: the root tree is at ${_rt_head:0:10} but cf-root is at ${_rt_tip:0:10} and it cannot be fast-forwarded - ${_rt_all} local change(s): ${_rt_mod} modified, ${_rt_unt} untracked. Nothing was built; reconcile the tree and publish again." >&2
  echo "  every path, so the reconcile does not start with a guess:" >&2
  git -C "$RT" status --porcelain | sed 's/^/    /' >&2
  exit 1
fi


step "sync source into the root tree"
# Collector-owned paths are not synced: the jobs lane pushes them to cf-root itself, and source's copy
# is a stale mirror. cv/ joined that list on 14 December: push_cv writes public/cv to source AND cf-root
# with a never-older comparison, and this publish was writing it again from source's HEAD with no
# comparison at all - so a newer set the jobs lane had carried to cf-root could be put back to source's
# older copy by a publish that reported success. One writer per file; the publish is not it. Without this the pages.dev half of a publish put a 9-row demonstrator feed over the
# 21 rows the collector had carried, which is the same fault the main-side exclude fixes, one host over.
# documents/ belongs here for the same reason as the rest: the documents sweep writes it, and on
# 13 December this list was one directory short. The sweep carried its result to main only, source
# kept a four-day-old manifest, and every publish rsynced that stale copy over cf-root - so pages.dev
# told visitors 66 documents had last been verified on 9 December while main said 13 December. The
# rule for membership is the one above: if a job writes the path, a publish must not.
# ONE LIST, ONE READER. deploy/ownership.txt is the only place a direction is written down, and
# scripts/ownership.mjs is the only thing that reads it, so a direction cannot land in one publisher
# and miss the other - which is what happened on 15 December, when forms/manifest.json was marked
# main-only in one of the two lists that preceded the ownership file and left unmarked in the other, and the publish stopped
# twice on identical bytes.
OWNERSHIP="$PUB/deploy/ownership.txt"
if [ ! -f "$OWNERSHIP" ]; then
  echo "STOPPED: $OWNERSHIP is missing, so this publish cannot tell which paths the collectors own." >&2
  exit 1
fi
_own() { ( cd "$PUB" && node scripts/ownership.mjs --paths "$1" ); }
COLLECTOR_EXCLUDES=()
COLLECTOR_PREFIXES=()
COLLECTOR_MAIN_ONLY=()
while IFS= read -r _p; do
  [ -n "$_p" ] || continue
  case "$_p" in
    *'/*') _d=${_p%/*}; COLLECTOR_PREFIXES+=("$_d"); COLLECTOR_EXCLUDES+=("--exclude=$_d/") ;;
    *)     COLLECTOR_PREFIXES+=("$_p"); COLLECTOR_EXCLUDES+=("--exclude=$_p") ;;
  esac
done < <(_own protect)
while IFS= read -r _p; do
  [ -n "$_p" ] || continue
  case "$_p" in *'/*') continue ;; esac
  COLLECTOR_MAIN_ONLY+=("$_p")   # the reader emits plain paths; a dir row was skipped above
done < <(_own 'carry!')
if [ "${#COLLECTOR_PREFIXES[@]}" -eq 0 ]; then
  echo "STOPPED: $OWNERSHIP names no protect path, so nothing would be protected." >&2
  exit 1
fi
step "collector-owned: ${#COLLECTOR_PREFIXES[@]} protect rule(s) and ${#COLLECTOR_MAIN_ONLY[@]} main-only path(s) from $OWNERSHIP, read by scripts/ownership.mjs"
is_collector_owned() {
  local f=$1 p
  for p in "${COLLECTOR_PREFIXES[@]}"; do
    case "$f" in "$p"|"$p"*) return 0 ;; "public/$p"|"public/$p"*) return 0 ;; esac
  done
  return 1
}
# deploy/ carries deploy/ownership.txt, which build:site's check-ownership.mjs reads on this tree
# too. It was not synced on the first migration publish and the cf-root build failed with
# "ownership: FAIL deploy/ownership.txt is missing" - the check doing its job on a tree that did
# not have the file. The publisher scripts live there as copies; the live ones are what run.
# WHAT A DIRECTORY ROW MEANS, AND WHAT IT DOES NOT.
# The ownership rows name directories at the REPO ROOT - jobs, courses, scholarships, documents, cv.
# This loop syncs public/, src/, scripts/, docs/ and deploy/, so an unanchored --exclude=cv/ matches
# the SERVED copy at public/cv (which the row is about) AND the source code at src/cv and scripts/cv
# (which it is not). The served copy has to stay out; the source code has to go in, and until this
# change it did not: scripts/cv/index-requirement-sets.mjs sat thirteen insertions behind source on
# cf-root while running in build:site, so pages.dev served records_with_items 0 for twelve of thirteen
# countries where github.io served 89, 320, 5, 494, 4, 151, 19, 4, 2, 155, 12 and 1446.
# And a row that says SOURCE owns a file INSIDE a collector-owned directory could never be true, which
# is why the publisher carried those files by hand instead. rsync honours the FIRST rule that matches,
# so an include before the exclude says it exactly:
#   public  : the collector's documents/ and scholarships/ stay out, except the files source owns
#   src,scripts: the source code under cv/ comes through, because the cv row is about the served copy
#   the rest: unchanged
excludes_for() {
  case "$1" in
    public)
      printf '%s\n' \
        "--include=/documents/" "--include=/documents/build.py" "--exclude=/documents/*" \
        "--include=/scholarships/" "--include=/scholarships/refresh.py" "--exclude=/scholarships/*" \
        "${COLLECTOR_EXCLUDES[@]}" ;;
    src|scripts)
      printf '%s\n' "--include=/cv/" "--include=/cv/***" "${COLLECTOR_EXCLUDES[@]}" ;;
    *)
      printf '%s\n' "${COLLECTOR_EXCLUDES[@]}" ;;
  esac
}
# tests/ is here because the build now reads it: build:site runs scripts/cv/check-cases.mjs, which
# reads tests/cv-cases/. Until 24 December 2026 nothing on cf-root read tests/, so leaving it out of
# this sync was invisible - and the first publish that wired the suite into the chain failed the root
# build with the stale expectation file cf-root had been carrying, while src/cv/parse.ts arrived
# because src/ is synced. A directory the build reads has to be a directory the build tree receives.
# THE SWEEP IS DERIVED FROM THE MANIFEST, NOT WRITTEN BESIDE IT (25 December). Until today it was the
# literal `public src scripts docs deploy tests` - a second copy of a fact deploy/ownership.txt owns, in
# the one place where being wrong is invisible. A directory the chain reads could be missing from it and
# no check had an opinion: tests/ was missing until 24 December and was added only after a publish failed
# the root build, and bank-input/ is carried by a separate block for the same reason. So the list now
# comes from the `sync` rows, and there are two refusals instead of one skip:
#   - no rows at all: the tree would receive no source and build whatever cf-root already held, which is
#     a publish that reports success and ships yesterday's site
#   - a row naming a directory source does not have: the row is wrong or the tree is, and either way the
#     `|| continue` that used to sit here turned that into a silent skip
SYNC_DIRS=()
while IFS= read -r _p; do
  [ -n "$_p" ] || continue
  case "$_p" in
    *'/*') SYNC_DIRS+=("${_p%/*}") ;;
    *)     SYNC_DIRS+=("$_p") ;;
  esac
done < <(_own sync)
if [ "${#SYNC_DIRS[@]}" -eq 0 ]; then
  echo "STOPPED: $OWNERSHIP names no sync path, so this tree would receive no source at all and would build whatever cf-root already holds. Nothing was built or committed." >&2
  exit 1
fi
step "sync: ${#SYNC_DIRS[@]} director(ies) from $OWNERSHIP - ${SYNC_DIRS[*]}"
for d in "${SYNC_DIRS[@]}"; do
  [ -d "$PUB/$d" ] || { echo "STOPPED: $OWNERSHIP declares a sync row for $d and source has no such directory, so the tree cannot receive it. Fix the row or the tree; nothing was built." >&2; exit 1; }
  _ex=()
  while IFS= read -r _line; do [ -n "$_line" ] && _ex+=("$_line"); done < <(excludes_for "$d")
  rsync -a "${_ex[@]}" "$PUB/$d/" "$RT/$d/" >> "$LOG" 2>&1 || { echo "STOPPED: rsync $d failed" >&2; exit 1; }
done
# The HTML entry is a template carrying %BASE_URL% placeholders AND the inline boot script that decides
# whether the intro splash shows. Until 16 December this publish never copied it, so cf-root kept its own
# copy from 10 December: the bundle updated on every publish and the HTML did not, which is why an
# HTML-resident fix could be live on github.io and absent from pages.dev while both stamped the same
# source. Carry the template, not the built file - the root build substitutes its own base into it.
if [ -f "$PUB/index.html" ]; then
  cp "$PUB/index.html" "$RT/index.html" >> "$LOG" 2>&1 || { echo "STOPPED: could not carry index.html into the root tree" >&2; exit 1; }
  echo "index.html carried from source: $(grep -c "BASE_URL" "$RT/index.html") BASE_URL placeholder(s)" >> "$LOG"
fi
# THE DOCUMENTS CLASSIFIER IS A BUILD PROGRAM, AND UNTIL 17 DECEMBER THIS PUBLISH NEVER CARRIED IT.
# This is a CARRY-RULE CHANGE, and the reason is that the declared rule and the implemented behaviour
# were different. deploy/ownership.txt declares both copies source-direction - line 59
# `documents/build.py  source  mirror` and line 62 `public/documents/build.py  source  mirror` - but
# the exclusion list this script builds comes from the protect rows, and line 54
# `documents  main  protect,dir` becomes --exclude=documents/: an UNANCHORED rsync exclude, which
# matches any directory named documents and so swallowed both documents/build.py and
# public/documents/. cf-root therefore kept a 13-14 December copy of the classifier while source fixed
# it on 17 December, and the two copies disagreed for as long as nobody ran the fixed one there.
# On 17 December at 21:16 the 7-case probe test - which runs in cf-root's build:site, because its file
# and fixtures travel in the scripts/ rsync - refused that stale program: eight FAIL lines reading
# "documents says 'ok', expected 'blocked'", exit 1, and the publish stopped with main published and
# pages.dev not. The guard was right; this publisher was missing a step. Carrying these two files is
# what makes the rows true for this branch. The rows are still shadowed by line 54 for any OTHER
# documents path, which is a separate fix (todo opened 17 December), not this one.
# cmp after each copy: a carry that copies without verifying is how the two classifiers drifted.
# public/scholarships/refresh.py is here for a different reason than the two documents files, and the
# same mechanism answers it. Both hosts serve /scholarships/refresh.py: github.io serves main's repo
# root, where the file lives at scholarships/refresh.py and the bot runs it; pages.dev serves public/,
# so the SAME url only exists there because a copy sits at public/scholarships/refresh.py. That copy is
# deliberate - it is what makes the url exist on the second host - and on 18 December the two hosts
# served different bytes from it: github.io f2099660eb796093 (23707), pages.dev f148f81538901bee
# (16623), because `scholarships protect,dir` excludes that directory name at any depth and the sync
# never updated the public copy. A url that answers 200 with a different program on each host is the
# served-divergence shape this repository keeps paying for, so it is carried explicitly like the pair
# above. The row in deploy/ownership.txt says mirror,carry-script for the same reason.
for f in documents/build.py public/documents/build.py public/scholarships/refresh.py; do
  [ -f "$PUB/$f" ] || { echo "STOPPED: source has no $f, so this publish cannot carry the documents classifier" >&2; exit 1; }
  cp "$PUB/$f" "$RT/$f" >> "$LOG" 2>&1 || { echo "STOPPED: could not carry $f into the root tree" >&2; exit 1; }
  cmp -s "$PUB/$f" "$RT/$f" || { echo "STOPPED: $f does not match source after the carry - the root tree would build a different program than source" >&2; exit 1; }
  echo "$f carried from source: sha256 $(sha256sum "$RT/$f" | cut -c1-16)" >> "$LOG"
done
# build-id.json IS NOT CARRIED AND NOT A BUILD STEP - IT IS WRITTEN BACK FROM WHAT THE HOST SERVES.
#
# History, because both earlier shapes looked right and failed differently. Until 17 December this block
# copied "$PUB/dist/build-id.json" - github.io's stamp - into "$RT/public/", and cf-root is a SOURCE tree
# Cloudflare builds itself, so pages.dev served a stamp naming index-xwUiMQva.js while its own index named
# index-DkTWqH56.js and that entry answered 404 with the SPA index as the body. Then the same day the
# publisher appended "node scripts/write-build-id.mjs" to cf-root's scripts.build and scripts.build:site
# and logged success - but scripts.build:site is a machine-generated 60-step chain that something in the
# publish rewrites, the committed package.json kept the step in build only, the build ran without it, and
# the deploy shipped no stamp at all: /build-id.json answered 404. A fix that reports success and does
# nothing is the worst of the three, because the log says it worked.
#
# So the stamp is measured from outside, after the deploy (see the write-back at the end of this file).
# Here we only remove any carried copy, so the window between this push and the write-back serves NO
# stamp rather than a wrong one: a missing file cannot be mistaken for an answer.
rm -f "$RT/public/build-id.json"
echo "build-id.json: carried copy removed; the build writes the stamp, and this publish only verifies it after the deploy" >> "$LOG"
# bank-input/ is the bank the build reads, and it sits at the repo root, so the public/ src/ scripts/
# docs/ sweep above never carried it. On 14 December that left cf-root building from public/bank, a
# copy nothing writes any more, dated 11 December: pages.dev served a bank 517 option edits behind
# github.io while its deploy stamp named the newest source commit. A build that succeeds on a fallback
# is worse than one that fails, so the input is carried here and the directory it resolved to is
# printed and checked before anything is built.
if [ -d "$PUB/bank-input" ]; then
  rsync -a "$PUB/bank-input/" "$RT/bank-input/" >> "$LOG" 2>&1 || { echo "STOPPED: rsync bank-input failed" >&2; exit 1; }
fi
BANK_RESOLVED=$(cd "$RT" && node --input-type=module -e "import {BANK_INPUT} from './scripts/bank-dir.mjs'; console.log(BANK_INPUT)" 2>>"$LOG")
echo "cf-root resolves its bank input to: ${BANK_RESOLVED:-<nothing>}"
if [ "$BANK_RESOLVED" != "bank-input" ]; then
  echo "STOPPED: the cf-root build would read the bank from '${BANK_RESOLVED:-<nothing>}' and not from bank-input/. Nothing was built or committed." >&2
  exit 1
fi

# forms/ sits outside public/ in the source tree, so it was never synced and pages.dev kept serving
# whatever page the root tree last had - on 11 Dec that was a forms page whose canonical and ten links
# still named github.io's /nursegulf/ base. The page and its stylesheet are build output, not collector
# data: the manifest and files/ stay the collectors' own and are not synced here.
# forms/forms.css stays build output: it is generated beside the page and nothing else writes it.
for f in forms/forms.css; do
  [ -f "$PUB/$f" ] || continue
  mkdir -p "$RT/$(dirname "$f")"
  cp "$PUB/$f" "$RT/$f" >> "$LOG" 2>&1 || { echo "STOPPED: could not sync $f" >&2; exit 1; }
done
# forms/index.html is the COLLECTOR's page. forms-recheck.yml renders it on main and commits it there,
# and the source tree's copy is a mirror that sweep never writes - so copying from $PUB overwrote the
# collector's page with one stamped days earlier on every publish, and the collector's work survived
# only when someone hand-copied it into dist. Take main's page instead. prerender.mjs in this tree
# rewrites its base and its stylesheet reference afterwards and fails the build if it names no
# stylesheet or carries no document rows, so main's copy goes through the same path source's did.
if ! git -C "$PUB" fetch -q git@github.com:apdullah111/nursegulf.git +main:refs/remotes/nursegulf-publish/main >> "$LOG" 2>&1; then
  echo "STOPPED: could not fetch main, so the forms page would ship from the source tree" >&2
  exit 1
fi
if ! git -C "$PUB" show refs/remotes/nursegulf-publish/main:forms/index.html > /tmp/cfroot-forms-main.$$ 2>>"$LOG"; then
  echo "STOPPED: could not read main's forms/index.html; refusing to ship the source tree's copy" >&2
  exit 1
fi
if ! grep -q '<tr' /tmp/cfroot-forms-main.$$; then
  echo "STOPPED: main's forms/index.html carries no document rows" >&2
  rm -f /tmp/cfroot-forms-main.$$
  exit 1
fi
mkdir -p "$RT/forms"
cp /tmp/cfroot-forms-main.$$ "$RT/forms/index.html" >> "$LOG" 2>&1 || { echo "STOPPED: could not place main's forms page" >&2; exit 1; }
echo "forms: page taken from main - $(grep -o 'last sweep[^<]*' "$RT/forms/index.html" | head -1)" >> "$LOG"
rm -f /tmp/cfroot-forms-main.$$

step "the root tree's own settings"
bash /downloads/cfroot-site-origin.sh >> "$LOG" 2>&1 || { echo "STOPPED: the root tree's own settings did not apply" >&2; exit 1; }
# The path base is no longer a literal in either file: scripts/host-base.mjs resolves it from SITE_BASE,
# then deploy/host-base in this tree, then the subpath default. So the guard checks the two things that
# decide it on THIS host - the marker says "/", and both files ask the resolver instead of carrying a
# value - and the build itself refuses a page that disagrees (scripts/check-base.mjs, after vite build).
# Until 23 December this guard grepped for "base: '/'," and a build passed it while serving a page whose
# every asset 404'd, because the literal it matched was in the file and the base it produced was not.
_rt_base=$(tr -d '[:space:]' < "$RT/deploy/host-base" 2>/dev/null || true)
# A FILE MAY BAKE THE ROOT BASE OR RESOLVE IT, and this host does the first on purpose. Until 24 December
# this refused a tree whose files bake `base: '/'` and `const BASE = '/'` literally, which is what cf-root
# carries after commit b958510aa reverted an attempt to give it source's file - the revert is a decision,
# and a check that contradicts a decision is the check that is wrong. What matters is kept: the marker
# must still say exactly "/", the baked value must be the root and nothing else, and a tree that resolves
# it through scripts/host-base.mjs is still accepted.
_bakes_root_base() {
  grep -q "hostBase()" "$RT/$1" && return 0
  case "$1" in
    vite.config.ts)         grep -Eq "^[[:space:]]*base:[[:space:]]*'/'[[:space:]]*,?[[:space:]]*$" "$RT/$1" ;;
    scripts/prerender.mjs)  grep -Eq "const BASE = '/'[[:space:]]*;" "$RT/$1" ;;
    *) return 1 ;;
  esac
}
if [ "$_rt_base" != "/" ] || ! _bakes_root_base scripts/prerender.mjs || ! _bakes_root_base vite.config.ts || ! grep -q "SITE_ORIGIN = 'https://nursegulf.pages.dev'" "$RT/scripts/site.mjs"; then
  echo "STOPPED: the root tree is carrying the wrong path base or the wrong origin (deploy/host-base='${_rt_base:-absent}')." >&2
  exit 1
fi

# sitemap.xml is build output that the build rewrites in the working tree, so the synced copy must be
# the one source committed rather than the one a build left lying there. The two cv files used to be in
# this list; they are written by push_cv now and excluded above, so writing them here would be the
# second author this change removes.
for f in public/sitemap.xml; do
  git -C "$PUB" show HEAD:"$f" > "$RT/$f" 2>/dev/null || true
done

# The mirror's build chain is GENERATED from the source chain, not hand-maintained. On 13 Dec 2026 a
# step was added to the source chain that writes the module src/Credits.tsx imports; the mirror's
# curated copy never ran it, every cf-root build died at vite with "Could not resolve
# ./generated/credits-ledger", and four publishes reached github.io and never reached pages.dev while
# the source CI stayed green. Exclusions are named with reasons in deploy/cfroot-chain.json; every
# other step added to source appears here on the next publish.
step "generate the mirror's build chain from the source chain"
if ! node "$PUB/scripts/cfroot-chain.mjs" --source "$PUB" --tree "$RT" >> "$LOG" 2>&1; then
  echo "STOPPED: the mirror's build chain could not be generated from the source chain; see $LOG" >&2
  exit 1
fi

cd "$RT" || exit 1
# What cf-root actually holds. The test that used to sit here asked whether the working tree differed
# from source, which is the tree compared with itself: on 14 December a publish whose commit was local
# only printed "cf-root already carries source: nothing pushed" and exited 0 while the remote was a
# commit behind. That is a publish that silently did not publish, and every downstream check agreed
# with it because there was nothing left to disagree with.
if ! git fetch -q origin cf-root 2>>"$LOG"; then
  echo "STOPPED: could not fetch cf-root, so this cannot tell whether the tree is already carried. Nothing was touched." >&2
  exit 1
fi

# THE BUILD INPUTS ARE GRADED BEFORE ANYTHING IS CARRIED (25 December). scripts/check-build-inputs.mjs
# existed and ran nowhere in this chain, so a path present on one branch and absent on another was found
# by whoever noticed the served pages disagree - the class the check was written for after batch-140.json
# went missing from cf-root. Its exit codes mean different things and must not read the same:
#   0  every carried path is on the branches that must have it
#   1  the branches disagree - this tree would build from a copy another branch has moved past
#   2  it could not read the list or a branch, so nothing was compared
# 2 is a REFUSAL here, never a pass: a gate that is green when its checker cannot run is worse than no
# gate, and `unreadable` and `agreed` must never print the same line. Until today the check itself could
# not tell those two apart - it resolved its refs lazily and reported an unreadable branch as
# "present on source and absent from cf-root" - so this wiring depends on the fix in that file.
echo "== build inputs: do the three branches agree?"
# --source WAS HEAD, AND THAT IS THE WHOLE DEFECT (25 December 2026). This tree is the cf-root checkout:
# its HEAD is a cf-root commit, and the root-level collector feeds that live on source are not in it. So
# the check compared the cf-root tree against main and cf-root, called that tree "source", and refused
# every publish with "scholarships/index.json: present on main and absent from source" for a file that
# source has had since 20 December. An instrument naming a branch it never read - the same sentence as
# this morning's ownership check and the stale-ref one, in a third place. Source is fetched here and
# named by its ref; if it cannot be fetched, the check refuses rather than comparing something else.
if ! git -C "$RT" fetch -q git@github.com:apdullah111/nursegulf.git +refs/heads/source:refs/remotes/origin/source >> "$LOG" 2>&1; then
  echo "STOPPED: could not fetch source into the cf-root tree, so the build inputs cannot be compared against the branch they come from. Nothing was carried, built or committed." >&2
  exit 1
fi
_bi=0
node "$RT/scripts/check-build-inputs.mjs" --repo "$RT" \
  --source refs/remotes/origin/source --main refs/remotes/origin/main \
  --cf-root refs/remotes/origin/cf-root \
  >> "$LOG" 2>&1 || _bi=$?
case "$_bi" in
  0) echo "build inputs: every carried path is present on the branches that must have it" ;;
  1) echo "STOPPED: the build inputs disagree across source, main and cf-root (see $LOG). This tree would build from a copy another branch has moved past. Nothing was carried, built or committed." >&2; exit 1 ;;
  2) echo "STOPPED: check-build-inputs could not read the list or a branch (see $LOG), so nothing about the build inputs was compared. Unverified is not agreed. Nothing was carried, built or committed." >&2; exit 1 ;;
  *) echo "STOPPED: check-build-inputs exited $_bi - neither agreement (0), disagreement (1) nor unreadable (2). Nothing was carried, built or committed." >&2; exit 1 ;;
esac

# Every collector-owned path, carried from main into this tree before the build, in one step.
# The three faults this week were one fault - a build tree keeping its own stale copy of a
# collector-owned path - and this is the place that stops the next one. Direction is decided by each
# path's commit time on each branch; a required entry that cannot be resolved stops the publish, an
# optional one is reported and skipped, and '!' entries are always taken because main is their only
# copy. It prints what it took, skipped and refused every time, so a skip is visible rather than silent.
echo "== carrying collector-owned paths from main into this tree"
if ! bash /downloads/carry-collector-owned.sh "$RT" refs/remotes/nursegulf-publish/main >> "$LOG" 2>&1; then
  echo "STOPPED: the collector-owned carry could not resolve a required path; see $LOG" >&2
  grep -E 'refus|carry:' "$LOG" | tail -5 >&2
  exit 1
fi
grep -E '^  |^carry:' "$LOG" | tail -20

# Collector-owned files the build READS must be current in this tree before it builds. A build that
# reads a stale copy prerenders a page nobody can tell is stale: the publish excludes documents/ from
# the sync, so on 15 December this tree kept a manifest six hours older than main's and Cloudflare
# prerendered /documents/ from it, printing a sweep time the served manifest contradicted.
# Take main's copy, newest-wins, and refuse rather than guess when either side is missing or when the
# tree somehow holds a NEWER copy than main - that is not a state a publish can resolve.
# THE REF HAS TO BE FRESH HERE (27 December 2026). This compares the tree's manifest against main's,
# and main is written by collectors every few minutes; on 27 December the deploy publisher had just
# carried main's probe_at 20:29:54 into the tree while this ref still held 14:55:02, so the comparison
# refused a tree that was only newer than a stale read. Read main again before asking the question.
if ! git -C "$PUB" fetch -q git@github.com:apdullah111/nursegulf.git +main:refs/remotes/nursegulf-publish/main >> "$LOG" 2>&1; then
  echo "STOPPED: could not read main, so this tree's documents manifest cannot be compared against it." >&2
  exit 1
fi
if ! git -C "$PUB" show refs/remotes/nursegulf-publish/main:documents/manifest.json > /tmp/cfroot-docs-manifest.$$ 2>>"$LOG"; then
  echo "STOPPED: could not read main's documents/manifest.json, so this build would prerender /documents/ from whatever the tree happens to hold." >&2
  exit 1
fi
_probe() { python3 -c "import json,sys;print(json.load(open(sys.argv[1])).get('probe_at','') or '')" "$1" 2>/dev/null || true; }
_ours=$(_probe "$RT/documents/manifest.json")
_theirs=$(_probe /tmp/cfroot-docs-manifest.$$)
if [ -z "$_theirs" ]; then
  echo "STOPPED: main's documents/manifest.json carries no probe_at; refusing to build from a manifest with no sweep in it." >&2
  rm -f /tmp/cfroot-docs-manifest.$$
  exit 1
fi
if [ -n "$_ours" ] && [ "$_ours" \> "$_theirs" ]; then
  echo "STOPPED: this tree's documents manifest ($_ours) is NEWER than main's ($_theirs); a publish cannot resolve that, a person has to." >&2
  rm -f /tmp/cfroot-docs-manifest.$$
  exit 1
fi
if [ "$_ours" != "$_theirs" ]; then
  mkdir -p "$RT/documents"
  cp /tmp/cfroot-docs-manifest.$$ "$RT/documents/manifest.json"
  echo "== documents/manifest.json: took main's copy (probe_at $_theirs; the tree had ${_ours:-none})"
fi
rm -f /tmp/cfroot-docs-manifest.$$

REMOTE_CF=$(git rev-parse FETCH_HEAD)
AHEAD=$(git rev-list --count "$REMOTE_CF"..HEAD 2>/dev/null || echo 0)
DIRTY=$(git status --porcelain | wc -l | tr -d ' ')
# A tree that matches source can still serve a page whose prerendered stamp is older than the
# documents manifest main now carries: /documents/ is rendered from THIS tree's manifest, which the
# publish never syncs, and on 15 December that left pages.dev on 06:38 while github.io served 06:39
# from the same probe. The page's own foot sentence promises the stamp names the newest completed
# sweep, so a stale one is the page contradicting itself. Treat a stamp that disagrees with main's
# manifest as work to carry, or the two hosts stay a minute apart until something else forces a build.
# A page whose stamp disagrees with main's manifest is no longer work to carry: the page's value is
# the newest completed probe and the manifest's is the emit clock, so they differ by design. The
# probe that used to set this flag has been removed with the override it served.
STALE_STAMP=0
if [ "$DIRTY" = "0" ] && [ "$AHEAD" = "0" ] && [ "$STALE_STAMP" = "0" ]; then
  step "nothing to carry: the tree matches source and cf-root holds it"
  echo "cf-root already carries source: nothing pushed (remote tip $REMOTE_CF, nothing ahead of it)"
  exit 0
fi
if [ "$AHEAD" != "0" ]; then
  echo "== cf-root is $AHEAD commit(s) behind what is committed in this tree; this run carries them"
fi

step "build"
rm -f /downloads/.build-ok-root
# Only an EXIT line written by THIS build counts. On 14 December the wait loop gave up while the build
# was still running and printed "the root build failed" for a build that then wrote EXIT=0: a fixed
# 300 s bound treated as a verdict, and a failure message that fires when nothing failed is how a real
# failure gets ignored next week. So: record where the log stood, read only past that mark, wait on the
# build's own process, and name which of the four outcomes actually happened.
_build_mark=$(wc -l < "$LOG" 2>/dev/null || echo 0)
printf 'build launched at %s, log mark %s\n' "$(date -Is)" "$_build_mark" >&2
bash /downloads/build-root.sh "$LOG" >> "$LOG" 2>&1 || { echo "STOPPED: the root build did not start" >&2; exit 1; }
_new_log() { tail -n "+$((_build_mark+1))" "$LOG" 2>/dev/null; }
for _ in $(seq 1 360); do
  [ -f /downloads/.build-ok-root ] && break
  _new_log | grep -q '^EXIT=' && break
  sleep 5
done
if [ ! -f /downloads/.build-ok-root ]; then
  _rc=$(_new_log | grep '^EXIT=' | tail -1)
  if [ -z "$_rc" ]; then
    echo "STOPPED: the root build is still running after 1800 s and wrote no exit line; this is not a failure verdict, nothing was committed. See $LOG" >&2
    tail -5 "$LOG" >&2
  elif [ "$_rc" != "EXIT=0" ]; then
    echo "STOPPED: the root build failed: it wrote $_rc. See $LOG" >&2
    tail -5 "$LOG" >&2
  else
    echo "STOPPED: the root build wrote EXIT=0 but left no marker at /downloads/.build-ok-root - the marker write itself is broken, not the build. See $LOG" >&2
    tail -5 "$LOG" >&2
  fi
  exit 1
fi



# The excludes list is the single declaration of who owns what on cf-root, and this is the rule
# enforced rather than remembered: after the sync and before anything is staged, no path the publish
# is about to push may sit under a collector-owned prefix. A conflict found during a rebase is a race
# we lost; a refusal here is a rule we enforced, and it names the path instead of a merge marker.
# Proved red by planting a collector path in a scratch tree (see the note in the commit message).
# The carry feeds the BUILD from main; it must not feed the COMMIT. Collector-owned paths are put back
# to this branch's own copies before staging, so the assertion below still sees a publish that commits
# none of them - the collector carries them to cf-root itself. Without this the carry is correct and the
# publish stops dead on "about to commit collector-owned path(s)", which is what happened on its first
# run.

# A collector-owned path in this tree whose bytes are main's bytes is the CARRY's copy, not the tree's:
# carry-collector-owned.sh writes main's blob into the tree before the build. Committing it is the
# point (Cloudflare builds from the commit, not from our local build), and a path whose bytes are NOT
# main's is still refused and restored, so the guard keeps its teeth against a stale tree copy.
# 15 December: the carry fed the build correctly (dist/cv/req-DE.json was 495 postings at 02:12:47Z)
# and the restore then put the tree's five-day-old copy back before staging, so the commit Cloudflare
# built from held 500 postings at 2026-12-10T14:11:58Z. The carry was right and useless at once.
is_carry_copy() {
  local f=$1 g="$1" h
  if ! git -C "$RT" cat-file -e "refs/remotes/nursegulf-publish/main:$g" 2>/dev/null; then
    g=${f#public/}
    git -C "$RT" cat-file -e "refs/remotes/nursegulf-publish/main:$g" 2>/dev/null || return 1
  fi
  [ -f "$RT/$f" ] || return 1
  h=$(git -C "$RT" hash-object "$RT/$f" 2>/dev/null) || return 1
  [ -n "$h" ] && [ "$h" = "$(git -C "$RT" rev-parse "refs/remotes/nursegulf-publish/main:$g")" ]
}

# A ! entry is main's only copy, so the COMMIT has to carry main's bytes - not the branch's older ones
# and not the build's rewrite of them. forms/manifest.json is written by the build's own emit step, so
# after the build its bytes are ours rather than main's, and the restore loop below then puts the
# branch's older copy back: on 15 December that committed a 12:45 manifest while main held 15:00, and
# Cloudflare rebuilt the page from 12:45 while github.io served 15:00. Same day, a sweep apart - which
# is the fault this closes.
for _f in "${COLLECTOR_MAIN_ONLY[@]}"; do
  [ -n "$_f" ] || continue
  _src="$_f"
  if ! git -C "$RT" cat-file -e "refs/remotes/nursegulf-publish/main:$_src" 2>/dev/null; then
    _src="public/$_f"
    git -C "$RT" cat-file -e "refs/remotes/nursegulf-publish/main:$_src" 2>/dev/null || continue
  fi
  mkdir -p "$RT/$(dirname "$_f")"
  git -C "$RT" show "refs/remotes/nursegulf-publish/main:$_src" > "$RT/$_f" 2>>"$LOG" || {
    echo "STOPPED: could not take main's $_f into the tree; a main-only path must carry main's bytes or not be committed" >&2; exit 1; }
  echo "     $_f: main is the only copy - main's bytes placed in the tree after the build" >> "$LOG"
done
_restored=""
_carried=""
while IFS= read -r _f; do
  [ -n "$_f" ] || continue
  if is_collector_owned "$_f"; then
    if is_carry_copy "$_f"; then _carried="$_carried $_f"; continue; fi
    git -C "$RT" checkout -- "$_f" 2>/dev/null && _restored="$_restored $_f"
  fi
done <<EOF
$(git -C "$RT" status --porcelain | awk '{print $2}')
EOF
echo "     collector-owned paths restored before staging:${_restored:- none}"
echo "     collector-owned paths committed because they carry main's bytes:${_carried:- none}"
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
    # With the ownership row back (23 December) this path is a carry! entry, and the loop above has
    # already placed main's bytes in the tree after the build. Those bytes are the collector's, so
    # they are the ones to commit; restoring the branch's older copy over them is the 15 December bug.
    if is_carry_copy "$_f"; then
      echo "     $_f: the build rewrote it, but main's bytes are in the tree - the collector's copy is committed, not the rewrite" >> "$LOG"
      continue
    fi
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
# The build prerenders /documents/ from THIS tree's documents manifest, which the publish never syncs
# (it is collector-owned), so the stamp can name a sweep older than the manifest served beside it.
# Set it from main's manifest, the same source of truth the publisher's main-side half uses.
# No documents stamp is forced here any more. The page's stamp comes from the bundle, which refuses
# an untrusted manifest probe_at and falls back to the newest last_probe in documents/state.json:
# the manifest's probe_at is the emit clock, not the sweep's finish time. Rewriting the page from the
# manifest here is what made pages.dev and github.io disagree on 15 December, in the direction of the
# wrong minute. The served page is dist/documents/index.html; nothing in the publish touches it now.
# the build rewrites the sitemap again; put source's committed copy back before staging
for f in public/sitemap.xml; do
  git -C "$PUB" show HEAD:"$f" > "$f" 2>/dev/null || true
done
# The marker a drift sample reads instead of reading git: /deploy-source.json at the site root names
# the source commit this pages.dev build was made from and the cf-root tip it was committed on top of.
# It has to be written into public/, not the repo root, because public/ is what the build copies to
# the served tree; a file at the root would sit in the repository and never be served.
# It changes on every publish, which means cf-root always has something to carry from now on: the
# "nothing to carry" line stops appearing, and that is the marker, not a fault.
SRC_SHA=$(git -C "$PUB" rev-parse HEAD)
# Fetched here rather than read from a possibly stale ref, so the field means what its name says.
git fetch origin cf-root --quiet >> "$LOG" 2>&1 || true
CF_BEFORE=$(git rev-parse --verify --quiet FETCH_HEAD | cut -c1-10 || true)
mkdir -p "$RT/public"
python3 - "$RT/public/deploy-source.json" "$SRC_SHA" "${CF_BEFORE:-unknown}" <<'MARKER' >> "$LOG" 2>&1 || { echo "STOPPED: could not write the deploy-source marker" >&2; exit 1; }
import json, sys, datetime
path, source, before = sys.argv[1], sys.argv[2], sys.argv[3]
json.dump({
    "_why": "names the commit this pages.dev deploy was built from, so a drift sample does not have to infer it",
    "source": source,
    "cf_root_before": before,
    "written_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
}, open(path, "w"), indent=1)
open(path, "a").write("\n")
MARKER
echo "== carrying the marker: deploy-source.json names source ${SRC_SHA:0:10}, on cf-root ${CF_BEFORE:-unknown}"
echo "   this is why a publish from now on always has something to carry: the marker changes every time"

# The build rewrites these in the working tree, and they are collector-owned: cv/ is written by
# push_cv and the sitemap by the build on both hosts. Restoring cf-root's own committed copies before
# staging is what keeps the publish from committing a path another writer owns - which the assertion
# below then checks rather than assumes.
# THE CARRY MUST REGENERATE WHAT SITS BESIDE WHAT IT CARRIES (21 December).
#
# cv/sets.json and cv/profile.json are descriptions of the req-*.json files next to them. This publish
# carries main's newer req files into the root tree, and the build then derives both descriptions from
# them. Restoring cf-root's committed copies after that put a description of yesterday's files beside
# today's, and the cv-index-agrees gate below refused - correctly, six countries at once, twice in one
# night. The restore exists so the publish does not commit a path another writer owns, and that reason
# still holds when the carry moved nothing. When the carry DID move a requirement file, the description
# has to move with it, or the commit ships a pair that disagrees with itself.
cv_moved=$(git -C "$RT" status --porcelain -- 'public/cv/req-*.json' | wc -l | tr -d ' ')
for f in public/sitemap.xml; do
  git -C "$RT" checkout -- "$f" >> "$LOG" 2>&1 || true
done
if [ "${cv_moved:-0}" -eq 0 ]; then
  for f in public/cv/sets.json public/cv/profile.json; do
    git -C "$RT" checkout -- "$f" >> "$LOG" 2>&1 || true
  done
else
  echo "== cv: ${cv_moved} requirement file(s) moved in this publish, so the index and profile are taken from main - the writer that made them from those same files - instead of cf-root's committed copies, which describe the files cf-root had before this publish"
  # main is the one writer of all three, in one commit; the build in this tree re-derives the index
  # with a new built_at and so its bytes are not main's, which the collector-owned guard refuses.
  # Taking main's carried blobs satisfies both: the guard sees main's bytes, and the gate sees an index
  # that describes exactly the requirement files this commit carries.
  # main holds these at cv/, the root tree holds them at public/cv/ - the same two roots the carry
  # resolves between. Try both rather than assume one, and write to the place this tree serves from.
  for _f in sets.json profile.json; do
    _placed=0
    for _src in "cv/$_f" "public/cv/$_f"; do
      if git -C "$RT" show "refs/remotes/nursegulf-publish/main:$_src" > "$RT/public/cv/$_f" 2>>"$LOG"; then
        _placed=1
        echo "   cv/$_f taken from main's $_src" >> "$LOG"
        break
      fi
    done
    if [ "$_placed" != "1" ]; then
      echo "STOPPED: the requirement files moved but main's cv/$_f could not be placed in the root tree, so the commit would carry a description of files it does not have. Nothing committed, nothing pushed." >&2
      exit 1
    fi
  done
fi
git add -A >> "$LOG" 2>&1
# The page a reader gets is the one the COMMIT carries, not the one our build produced: pages.dev is
# built by Cloudflare from the commit, and the staging step above can put a different file in it than
# the build wrote. So the guard reads the STAGED blob. On 15 December the two diverged in exactly this
# way - the build made a 15:00 page while the commit carried a 12:45 one, because a main-only path was
# restored to the branch's copy before staging - and a guard reading the working tree said nothing.
# Reading the staged file catches both that and the original 8 Dec page: it is a second, independent
# net under the place-main's-bytes step, and it does not depend on that step being right.
if ! git -C "$RT" show :forms/index.html > /tmp/cfroot-staged-page.$$ 2>>"$LOG"; then
  echo "STOPPED: nothing is staged at forms/index.html, so the page this commit would publish cannot be checked. Nothing committed, nothing pushed." >&2
  rm -f /tmp/cfroot-staged-page.$$
  exit 1
fi
if ! python3 - /tmp/cfroot-staged-page.$$ "$PUB" <<'FORMSSTAMP' >> "$LOG" 2>&1
import datetime, json, os, re, subprocess, sys
page_path, pub = sys.argv[1], sys.argv[2]
try:
    html = open(page_path, encoding='utf-8').read()
except OSError as e:
    sys.exit('cf-root forms page: cannot read the page this commit would publish (%s)' % e)
m = re.search(r'last sweep (\d{1,2} \w{3} \d{4}), (\d{2}:\d{2}) UTC', html)
if not m:
    sys.exit('cf-root forms page: the page this commit would publish carries no sweep stamp, so it '
             'cannot be shown to be current')
stamp = datetime.datetime.strptime(m.group(1) + ' ' + m.group(2), '%d %b %Y %H:%M').replace(
    tzinfo=datetime.timezone.utc)
# THE COMPARISON MOVED OFF THE MANIFEST WITH THE MANIFEST ITSELF, AND IT NOW ANSWERS A NARROWER
# QUESTION - said here rather than left to look like the old check under a new name. The old check
# asked "is the manifest this publish is about to ship main's manifest": it compared a 187 KB base
# of rows, etags and sha256s, which this publish no longer ships at all. The question it was really
# serving is the one that matters to a reader: can the page this commit publishes be shown to be as
# new as the newest sweep main knows about? The committed forms/sweep.json answers exactly that,
# because it is written by the same emit that writes the page and carries that emit's probe_at. What
# is no longer checked: that the row-level base behind the page matches main's byte for byte. That
# comparison has no subject now - the base is in the actions cache, not in either tree.
def main_sweep():
    raw = subprocess.run(['git', '-C', pub, 'show',
                          'refs/remotes/nursegulf-publish/main:forms/sweep.json'],
                         capture_output=True, text=True)
    if raw.returncode == 0:
        try:
            at = (json.loads(raw.stdout or '{}') or {}).get('probe_at')
        except ValueError:
            at = None
        if at:
            return at, "main's committed forms/sweep.json"
    # A stamp that cannot be read is not a sweep that did not happen. Fall back to the collector's
    # live manifest in the publish tree - the file the build just diffed against - and print which
    # one answered, so a publish that leaned on the fallback is visible rather than assumed.
    try:
        with open(os.path.join(pub, 'forms', 'manifest.json'), encoding='utf-8') as fh:
            at = (json.load(fh) or {}).get('probe_at')
    except (OSError, ValueError):
        at = None
    if at:
        return at, 'the live forms/manifest.json in the publish tree'
    return None, None

probe, sweep_from = main_sweep()
if not probe:
    sys.exit("cf-root forms page: neither main's committed forms/sweep.json nor the live manifest "
             "in the publish tree names a sweep, so there is nothing to compare against")
# RULE for every comparison in this publisher: compare at the precision of the thing being
# compared, never at the precision of the field that happens to hold it. This page prints the sweep
# to the minute and the manifest carries seconds, so a naive compare calls a forty-second gap
# staleness and stops a correct publish. Truncate the finer value to the coarser one first.
want = datetime.datetime.fromisoformat(probe).replace(second=0, microsecond=0)
if stamp < want:
    sys.exit('cf-root forms page: this commit would publish a page naming %s but the collector\'s newest '
             'sweep is %s; refusing to commit a page older than the sweep main records'
             % (stamp.strftime('%Y-%m-%dT%H:%MZ'), want.strftime('%Y-%m-%dT%H:%MZ')))
print('forms: the staged page names %s, not older than the sweep %s names (%s)'
      % (stamp.strftime('%Y-%m-%dT%H:%MZ'), want.strftime('%Y-%m-%dT%H:%MZ'), sweep_from))
FORMSSTAMP
then
  echo "STOPPED: the /forms/ page this commit would publish is older than the collector's newest sweep, or cannot be shown to be current. Nothing committed, nothing pushed." >&2
  grep -E 'cf-root forms page' "$LOG" | tail -2 >&2
  rm -f /tmp/cfroot-staged-page.$$
  exit 1
fi
rm -f /tmp/cfroot-staged-page.$$
grep -E 'forms: the staged page names' "$LOG" | tail -1
# The rule enforced rather than remembered: no path this publish is about to COMMIT may sit under a
# collector-owned prefix. It is checked on the staged set, not on the working tree, because the build
# legitimately rewrites some collector-owned artefacts (public/cv/sets.json) and the commit step puts
# the committed copy back - the tree being dirty is not the fault; the commit carrying it would be.
_offenders=""
while IFS= read -r f; do
  [ -n "$f" ] || continue
  if is_collector_owned "$f" && ! is_carry_copy "$f"; then _offenders="$_offenders $f"; fi
done <<EOF
$(git -C "$RT" diff --cached --name-only | sort -u)
EOF
if [ -n "$_offenders" ]; then
  echo "STOPPED: the publish is about to commit collector-owned path(s):$_offenders" >&2
  echo "  One writer per file. These belong to the collector; unstage them and find why they changed." >&2
  git -C "$RT" reset -q -- $_offenders 2>/dev/null || true
  exit 1
fi
echo "collector-owned paths: none in the staged set"

# ---- THE CV INDEX, ON THIS HOST TOO -------------------------------------------------------------
# The main half runs scripts/check-cv-index-agrees.mjs over the tree it is about to push, and until 20
# December that was the only half that ran it. cf-root's public/cv/sets.json sat at 14 December's
# counts beside requirement files the daily refresh had rewritten that morning - twelve countries
# declared at the wrong size, AE among them reading 0 over a file holding 106 - and no gate on this
# side could see it, because nothing here compared the index with the files served next to it. A check
# that covers one of the two hosts it exists to keep honest is the shape of the instruments that went
# blind in December: the coverage, not the check, was the defect.
# It reads $RT/public, the directory this host serves, AFTER the restore above has put the branch's own
# index back and after the rsync, so it grades the bytes the commit will carry rather than the ones the
# build produced. Same contract as the main half: 0 agrees, 1 refuses, anything else is the GATE unable
# to run and says so without stopping a publish over its own fault.
if [ ! -f "$PUB/scripts/check-cv-index-agrees.mjs" ]; then
  echo "STOPPED: $PUB/scripts/check-cv-index-agrees.mjs is missing, so this host's CV index cannot be checked. Nothing committed, nothing pushed." >&2
  exit 1
fi
node "$PUB/scripts/check-cv-index-agrees.mjs" --dir "$RT/public" >> "$LOG" 2>&1
CV_RC=$?
case "$CV_RC" in
  0) grep -E "cv-index-agrees:" "$LOG" | tail -2 ;;
  1) echo "STOPPED: this host's cv/sets.json disagrees with the requirement files served beside it. Nothing committed, nothing pushed." >&2
     grep -E "cv-index-agrees:|^  [A-Z]{2}:|served but not listed" "$LOG" | tail -8 >&2
     exit 1 ;;
  *) echo "WARNING: the CV index check could not run on this host (exit $CV_RC). The publish continues; this is the GATE failing, not the site." >&2 ;;
esac
# An empty commit is not a failure. On 13 December a publish whose only cf-root change was a collector
# feed already carried there stopped with "commit failed" and reported the two hosts on different
# generations, when cf-root was simply already correct. Nothing to carry is the outcome the publish
# wants, not an error.
if git diff --cached --quiet; then
  if [ "$AHEAD" = "0" ]; then
    step "nothing to carry: cf-root already matches this publish"
    echo "cf-root already carries this publish: nothing pushed"
    exit 0
  fi
  echo "     nothing new to commit, but $AHEAD commit(s) are committed here and not on cf-root: pushing those"
fi
git commit -F <(printf '%s\n' "$MSG") --quiet >> "$LOG" 2>&1 || { echo "STOPPED: commit failed" >&2; exit 1; }

step "rebase on cf-root and push"
# What this publish actually changed, recorded before the rebase touches anything. On 12 December
# the rebase reported "dropping <commit> ... patch contents already upstream" and then pushed
# nothing, while the file it carried (scholarships/refresh.py) was still the old one on cf-root:
# the phase printed success for a change it had discarded. So the files are kept here and checked
# against what cf-root holds once the push is done.
PRECOMMIT=$(git rev-parse HEAD)
# What this run carries, measured against what cf-root held before it: that is the set whose landing
# has to be proved, not the files of one commit. On 14 December the check compared the file against
# the commit made before the rebase, so a collector that wrote the same feed 40 seconds into the
# publish read as "cf-root does not carry the files this publish changed" while cf-root was correct.
CHANGED=$(git diff --name-only "$REMOTE_CF"..HEAD 2>/dev/null || true)
# cf-root has more than one writer. The three feed collectors carry their own files to it from
# feeds-refresh.yml, and on 13 December a cycle that wrote three feeds produced four pushes in six
# minutes (events 13:55:07Z, scholarships 13:55:38Z, courses 13:56:15Z, events 14:01:40Z), so a
# publish's push can be rejected by a carry that landed between its fetch and its push. A rejection
# here is a race, not a fault in the tree, so it gets the ordinary git answer: re-fetch, rebase, push
# again, three attempts with a short backoff. It does not get a force - cf-root's carry commits are
# the collector's work and a force would drop them. What it must never do is leave main published
# while cf-root sits behind without saying so, so a failed run names the tip it was competing against
# and says plainly which host is behind.
pushed=""
competing=""
for attempt in 1 2 3; do
  if ! git fetch origin cf-root --quiet >> "$LOG" 2>&1; then
    echo "     attempt $attempt: could not fetch cf-root" >> "$LOG"
    sleep $((attempt * 3))
    continue
  fi
  competing=$(git rev-parse --short FETCH_HEAD)
  pre_rebase=$(git rev-parse HEAD)
  if ! git rebase FETCH_HEAD >> "$LOG" 2>&1; then
    git rebase --abort >> "$LOG" 2>&1 || true
    echo "STOPPED: rebase onto cf-root ($competing) failed. That is a content conflict rather than a race, so it is not retried; resolve by hand." >&2
    exit 1
  fi
  # The rebase rewrites commits by definition, so ancestry cannot be compared across it. What must not
  # happen is a commit DISAPPEARING: on 16 December a rebase against a stale idea of the tip dropped
  # commits and three lanes then read three different shas. This compares the subjects near the tip
  # before the operation with the subjects in the result. It is a heuristic - subjects rather than shas,
  # so duplicate subjects could mask a drop - and a pass is not a proof.
  if ! node /downloads/pub/scripts/assert-no-dropped-commits.mjs --before "$pre_rebase" --after HEAD >> "$LOG" 2>&1; then
    echo "STOPPED: the rebase onto cf-root dropped commit(s) that were on the branch before it. See $LOG; re-apply them rather than pushing." >&2
    exit 1
  fi
  if git push git@github.com:apdullah111/nursegulf.git HEAD:cf-root >> "$LOG" 2>&1; then
    pushed=$(git rev-parse --short HEAD)
    echo "cf-root pushed: $pushed (attempt $attempt, against cf-root at $competing)"
    break
  fi
  echo "     attempt $attempt: push rejected; cf-root was at $competing. Re-fetching and rebasing." >> "$LOG"
  sleep $((attempt * 3))
done
if [ -z "$pushed" ]; then
  # An empty tip reads like a formatting bug at 3am, so the message says why it is empty rather
  # than printing nothing after "was". No fetch succeeding means the network or the remote, not a
  # race, and the two want different actions from whoever reads it.
  if [ -n "$competing" ]; then
    echo "STOPPED: push to cf-root failed three times; the last tip it competed against was $competing." >&2
  else
    echo "STOPPED: push to cf-root failed three times and no fetch of cf-root succeeded, so there is no tip to name." >&2
    echo "         That is the network or the remote rather than a race with a carry." >&2
  fi
  echo "         main IS published, so github.io serves this publish and pages.dev does not: the two hosts" >&2
  echo "         are on different generations until a collector carry or the next publish lands on cf-root." >&2
  echo "         Nothing was forced and the tree is intact; re-run the pages.dev half to carry it." >&2
  exit 1
fi
if [ -n "$CHANGED" ]; then
  git fetch origin cf-root --quiet >> "$LOG" 2>&1
  COMPARE=${COLLECTOR_COMPARE:-$PUB/scripts/collector-feed-compare.py}
  dropped=""
  newer=""
  for f in $CHANGED; do
    # A path another writer owns is not a path this publish carried or dropped. Its difference between
    # the pre-commit tree and cf-root is the collector's doing, so it is not evidence either way.
    if is_collector_owned "$f"; then continue; fi
    have_ours=0; have_theirs=0
    git cat-file -e "$PRECOMMIT:$f" 2>/dev/null && have_ours=1
    git cat-file -e "FETCH_HEAD:$f" 2>/dev/null && have_theirs=1
    if [ "$have_ours" = "1" ] && [ "$have_theirs" = "0" ]; then dropped="$dropped $f(absent)"; continue; fi
    if [ "$have_ours" = "0" ] && [ "$have_theirs" = "1" ]; then
      # the publish deleted it and cf-root still has it: a deletion the push did not carry
      dropped="$dropped $f(still present)"; continue
    fi
    if [ "$have_ours" = "0" ] && [ "$have_theirs" = "0" ]; then continue; fi
    git show "$PRECOMMIT:$f" > /tmp/cf-ours.$$ 2>/dev/null || continue
    git show "FETCH_HEAD:$f" > /tmp/cf-theirs.$$ 2>/dev/null || continue
    line=$(python3 "$COMPARE" /tmp/cf-ours.$$ /tmp/cf-theirs.$$ 2>/dev/null)
    verdict=${line%% *}
    case "$verdict" in
      identical) : ;;
      take-theirs) newer="$newer $f" ;;   # a collector wrote a newer copy during this publish: correct
      keep-ours) dropped="$dropped $f(older copy on cf-root)" ;;
      *) dropped="$dropped $f(unexplained: ${line:-no verdict})" ;;
    esac
    rm -f /tmp/cf-ours.$$ /tmp/cf-theirs.$$
  done
  if [ -n "$dropped" ]; then
    echo "STOPPED: cf-root does not carry what this publish changed:$dropped" >&2
    echo "         The push reported success but cf-root holds something older or different. Nothing else was touched." >&2
    exit 1
  fi
  n=$(echo "$CHANGED" | wc -l | tr -d ' ')
  if [ -n "$newer" ]; then
    echo "cf-root carries every file this publish changed ($n checked); a newer collector copy landed on:$newer"
  else
    echo "cf-root carries every file this publish changed ($n file(s) checked)"
  fi
  # THE CHECK ABOVE VERIFIES THE COMMIT, NOT THE PUBLISH. Its file list is the diff of the commit it
  # just made, so a file the publish meant to change but never staged is invisible to it - which is
  # how batch-140's input reached source and github.io but not cf-root on 21 December, leaving
  # pages.dev rebuilding the bank from inputs that lacked it. This second reading asks the branch the
  # build will read whether it holds every input this tree builds from, by bytes. Two readings on the
  # real trees: it fails on cf-root e798dd5ca (batch-140.json absent) and passes on f7b607807.
  if ! node "$PUB/scripts/check-cfroot-bank-inputs.mjs" --tree "$RT" --ref FETCH_HEAD >> "$LOG" 2>&1; then
    echo "STOPPED: the branch this commit pushes does not carry every bank input this tree builds from. Nothing else was touched." >&2
    grep -E 'check-cfroot-bank-inputs' "$LOG" | tail -3 >&2
    exit 1
  fi
fi

# ---- pages.dev's build-id.json: VERIFIED, never written --------------------------------------------
# Until 18 December this block WROTE public/build-id.json from what the host served and committed it.
# That made the record a second writer of the file the build now produces (build:site's last step is
# scripts/write-build-id.mjs), and it made the record depend on THIS process surviving the deploy -
# which on the night of 17-18 December it twice did not. A write-back that never runs is
# indistinguishable from a stamp that was never written.
#
# So this block only checks. It reads what the host serves - the stamp, the entry the served index
# names, and the sha256 of that entry's bytes - and reports agreement or a named mismatch. It never
# writes, never commits and never pushes. A mismatch is a finding about the deploy, not a correction
# to the stamp, and it goes to this log rather than into the served tree so the served tree keeps
# exactly one writer.
#
# Every failure here says what it is about and nothing about the hosts: the site is deployed and
# serving by the time this runs.
if [ -n "${SRC_SHA:-}" ]; then
  (
    CF=https://nursegulf.pages.dev
    waited=0
    live=0
    while [ "$waited" -lt 900 ]; do
      ds=$(curl -fsS --max-time 20 "$CF/deploy-source.json?cb=$(date +%s)" 2>/dev/null || true)
      case "$ds" in *"$SRC_SHA"*) live=1; break ;; esac
      sleep 30
      waited=$((waited + 30))
    done
    if [ "$live" != "1" ]; then
      echo "pages.dev stamp: NOT CHECKED - deploy-source.json did not name $SRC_SHA within 15 minutes, so there was nothing to compare. This is about the CHECK only; the hosts are unaffected."
      exit 0
    fi
    python3 - "$CF" "$SRC_SHA" <<'STAMPVERIFY'
import hashlib, json, sys, time, urllib.request

cf, src = sys.argv[1], sys.argv[2]

# A User-Agent is not cosmetic: Cloudflare answers 403 to the default python-urllib agent, and a 403
# reported as "no stamp served" would be a check blaming the build for a bot block.
UA = {'User-Agent': 'nursegulf-publish/1.0 (+build-id verification)'}

def get(path, binary=False):
    url = "%s/%s?cb=%d" % (cf, path.lstrip('/'), int(time.time() * 1000))
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=45) as r:
        data = r.read()
    return data if binary else data.decode('utf-8', 'replace')

try:
    raw = get('build-id.json')
except urllib.error.HTTPError as exc:
    if exc.code == 404:
        print("pages.dev stamp: NO STAMP SERVED - /build-id.json answered 404, so the build did not write one. That is a finding about the build, not about this check.")
    else:
        print("pages.dev stamp: NOT CHECKED - /build-id.json answered HTTP %s, which is the edge refusing this client rather than a statement about the stamp." % exc.code)
    raise SystemExit(0)
except Exception as exc:
    print("pages.dev stamp: NOT CHECKED - /build-id.json did not answer (%s). This is about the CHECK only; the hosts are unaffected." % exc)
    raise SystemExit(0)
try:
    stamp = json.loads(raw)
except Exception as exc:
    print("pages.dev stamp: UNREADABLE - /build-id.json did not parse (%s)." % exc)
    raise SystemExit(0)

named = stamp.get('entry_name') or ''
want = stamp.get('entry_sha256') or ''
html = get('/')
import re
m = re.search(r'assets/index-[A-Za-z0-9_-]+\.js', html)
served_entry = m.group(0) if m else ''
try:
    body = get(served_entry, binary=True) if served_entry else b''
    served_sha = hashlib.sha256(body).hexdigest() if body else ''
except Exception:
    served_sha = ''

print("pages.dev stamp: source_sha %s build_commit %s built_at %s" % (
    (stamp.get('source_sha') or '(none)')[:10], (stamp.get('build_commit') or '(local)')[:10], stamp.get('built_at')))
problems = []
if named != served_entry:
    problems.append("names %s but the served index names %s" % (named or '(nothing)', served_entry or '(nothing)'))
if want and served_sha and want != served_sha:
    problems.append("names sha256 %s but the served bytes hash to %s" % (want[:16], served_sha[:16]))
if not served_entry:
    problems.append("the served index names no entry to compare against")
if problems:
    print("pages.dev stamp: MISMATCH - " + "; ".join(problems) + ". A finding about the deploy, not a correction to the stamp.")
    raise SystemExit(0)
print("pages.dev stamp: CORROBORATED - %s, sha256 %s, both measured from the host" % (served_entry, served_sha[:16]))
STAMPVERIFY
  ) >> "$LOG" 2>&1 || echo "pages.dev stamp: the verification subshell exited non-zero. That is about the CHECK only; the hosts are unaffected." >> "$LOG"
fi
