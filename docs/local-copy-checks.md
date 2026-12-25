# Checks that read a local tree, a local copy, or a ref

Written 25 December 2026, after three checks in one day gave a confident answer about something they
could not actually see:

- `check-ownership` asked the working tree whether a path exists, and gave two answers for one commit
  (72/72 in a fresh clone, 71/72 in a built tree).
- `check-build-inputs` resolved `origin/source` with `rev-parse` and treated a **stale** ref as the
  current branch, then reported `DISAGREE scholarships/index.json: present on main and absent from
  source` for a file that is on both.
- `check-publisher-shapes` asked whether a keyword was glued to a **letter**, so `done# The HTML
  entry ...` - the line that shipped - passed a test written to catch exactly that.

None was sloppy. Each was right about the cases its author had in mind. The pattern: **a check is only
as good as the set of inputs it was proved against, and that set is always drawn from what has already
gone wrong.** This file is the inventory of the inputs, so the fourth one can be found before it fires.

## The three questions to ask of any check

1. **What does it read?** The working tree, a ref, a copy outside the repository, or build output.
2. **What does it believe that input is?** "The tree under test", "the current origin/main", "the build
   of this commit", "the same copy the publisher used".
3. **What does it say when the belief is false?** If the answer is "the same thing it says when the
   belief is true", the check cannot be trusted for that input.

## The table

`ref` = a git ref; `copy` = a directory outside the repository; `tree` = the working tree;
`output` = build output. Line numbers are as of 4b5ef10.

| Check | Reads | Believes it is | How it lies when the belief is false | Guard today |
| --- | --- | --- | --- | --- |
| `check-ownership.mjs` | `tree` + `ref` | `HEAD` is the commit under test; `origin/main` was fetched by this run | A working-tree stat gives two verdicts for one commit | Existence asked of `TREE:path` via `cat-file -e`; the ref comes from `scripts/refs.mjs`, and the verdict line names the commit it read. |
| `check-build-inputs.mjs` | `ref` | `origin/source`, `origin/main`, `origin/cf-root` were fetched by this run | A stale ref resolves fine, so a file present on both is reported absent from one - which is what happened on 25 Dec | Every ref fetched through `scripts/refs.mjs`; a failed fetch is NOT-RUN exit 2, and each verdict names the commit it read. |
| `check-mirror-copies.mjs` | `ref` + `tree` | `origin/main`'s bytes for each mirrored path | Stale `origin/main` compares today's tree with an old main | Fetches `main` only when the ref is missing, then reads `FETCH_HEAD` (L47-57). A present-but-stale ref is used without a fetch. |
| `check-mirror-time.mjs` | `ref` | `origin/main` / `origin/source` were fetched by this run | Stale refs make a fresh mirror look old, or the reverse | Both sides fetched once before any comparison; a failed fetch is NOT-RUN exit 2. |
| `check-path-set.mjs` | `ref` | `origin/main` / `origin/cf-root` were fetched by this run | A served comparison that cannot see the tree it compares to is a comparison of one thing | Both fetched up front; unreadable is NOT-RUN exit 2 rather than a note. |
| `check-workflow-mirror.mjs` | `ref` | `HEAD` vs `FETCH_HEAD` | `FETCH_HEAD` is whatever was fetched last - possibly a different branch | Names the ref it compared (L49); no age or branch-identity check. |
| `watch-deploy-drift.mjs` | `ref` | `FETCH_HEAD` is the cf-root tip | A stale `FETCH_HEAD` reports drift that is not there | Prints the tip and its commit date (L32-33). |
| `bank_tell_gate.py` | `ref` | `--head` / `--bank-ref` were fetched by this run | Same staleness as build-inputs | Resolves each ref through `node scripts/refs.mjs --resolve`; a failed fetch is NOT-RUN. |
| `audit-served.mjs` | `copy` | the runtime copy at `/downloads/block/scripts/audit-served.mjs` is this file | The block copy is from 8 December; every rule added since is advisory on the publish path | The publisher prints both hashes and the date when they differ. |
| `carry-before-build.py` | `copy` + `ref` | `/downloads/pub` is the build tree for `refs/remotes/origin/main` | A `pub` left behind by an earlier run is treated as this run's | Records the tree and HEAD in the cycle record; reads it back with both. |
| `record-cycle-dirt.py` | `copy` | `/downloads/pub` at its own `HEAD` | A record for another tree or HEAD excuses someone else's change | Record names tree + HEAD, and `check-tree-clean.mjs` refuses a record made at a different HEAD (L71-83). This is the pattern the rest should copy. |
| `check-tree-clean.mjs` | `copy` + `ref` | the record belongs to this tree at this `HEAD` | A stale record excuses a change made after it | Compares `rev-parse HEAD` in the named tree with the record's HEAD. |
| `check-publish-inputs.mjs` | `copy` + `ref` | `--tree /downloads/pub` is the tree being published, `origin/main` is current | A wrong or stale tree gives a verdict about a publish that is not happening | The operator passes the tree explicitly (L28). No provenance check on the tree. |
| `check-cfroot-bank-inputs.mjs` | `copy` + `ref` | `--tree /downloads/pub`, `--ref origin/cf-root` | Same | Operator-passed, no provenance check. |
| `check-patch-handover.mjs` | `copy` | the clone it runs in is of the branch the patch targets | A clone of another branch checks the wrong base | Stated in the header (L16); the operator supplies the clone. |
| `check-patch-landed.mjs` | `copy` | the index it is given came from the patched clone | A stale index makes a landed patch look unlanded | `--expect-index` is required, so it cannot silently default. |
| `check-option-length.mjs` | `tree` + `output` | `public/bank/index.json` describes the batch files in `bank-input/` | A `public/bank` from an older build makes the population disagree with the files | Prints the tree and the uncommitted count in `public/bank` on every run (L465). |
| `check-duplicate-stems.mjs` | `tree` + `output` | the build input is the bank, `public/bank` is stripped | Reading `public/bank` would walk an empty tree | Reads `bank-input/` by design (L35-37); records HEAD (L127). |
| `check-jobs-freshness.mjs` | `tree` + `ref` | the working copy of `public/jobs/index.json` is this build's, and `HEAD`'s blob is what was committed | A working copy from another generation is compared with this commit's blob | Compares against `HEAD:path` (L190-192) and can be told the working copy differs by design (L51). |
| `check-links.mjs` | `tree` | the tree it runs in is the tree being checked | Wrong cwd checks the wrong tree | Prints `branch @ hash` and dirty/clean (L119-121). |
| `check-keys-present.mjs` | `output` | `public/bank/index.json` and the batch dir agree | Neither is provenance-checked | Population is printed. |
| `check-bank-licences.mjs` | `tree` + `output` | `--bank` is the bank, the lock file is the lock | A `--bank` pointing at a stripped tree finds nothing | Operator-passed `--bank`, defaults to `public/bank`. |

## The rule this table implies

**A check that cannot tell what it is looking at must say NOT-RUN, not a verdict.** The five ref readers
now share `scripts/refs.mjs`: a ref is trusted only when THIS RUN fetched it, the fetched commit is named
in every verdict, and a failed fetch is a refusal rather than a fall back to whatever ref was on disk.
Proved by `node scripts/refs.mjs --self-test` (a stale local ref is refreshed; an unknown branch is
refused) and by a stale-clone reproduction of the 25 December refusal: the old rule prints "present on
main and absent from source" on a clone whose `origin/source` is behind, and the new rule fetches and
agrees. The rule is not about age - a quiet repository has an old tip and that is fine.

**A verdict about a copy must carry the copy's identity.** The good pattern already exists in
`record-cycle-dirt.py` + `check-tree-clean.mjs`: the record names the tree and the HEAD it was made at,
and the check refuses a record made elsewhere. Every check that reads `/downloads/pub`, `/downloads/block`
or `/downloads/root-tree` should name the HEAD it read and print it in the verdict line.

**Green on an unread input is the worst outcome.** `check-path-set.mjs` prints a note and continues when
`origin/main` is unreadable. That is a deliberate choice for a served-side comparison, but it is the same
shape as the two defects above, and it should be listed here rather than discovered later.
