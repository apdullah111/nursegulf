# Ownership migration - where it stands and what is left

Preservation commit, 15 December. `deploy/ownership.txt` and its reader and check are landed and
inert: nothing in the repository reads them yet except `scripts/check-ownership.mjs`, which is not
wired into a build yet either. This file is the handoff so the next run does not have to rediscover
what it cost this one.

## The fact being consolidated

One direction per path, declared, never inferred. `deploy/collector-owned.txt` and
`deploy/collector-carry.txt` encode the same fact in two files, and on 15 December a direction landed
in one and not the other: `forms/manifest.json` was marked main-only in collector-owned.txt and left
unmarked in collector-carry.txt, and the publish stopped twice comparing identical bytes by commit
time. `scripts/mirror-copies.json` is a third place that already carried a direction, correctly.

## What is in this commit

- `deploy/ownership.txt` - 31 rows, `path <TAB> direction <TAB> roles`. Direction is `main` or
  `source`; there is no third value. Roles are `mirror`, `carry`, `protect`, with `?` (optional
  carry) and `dir` (directory rule) as modifiers. The header carries two rules that were expensive:
  a built page can never be a mirror (base `/` against `/nursegulf/` makes every asset line differ),
  and `events/` has no row because deploy-excludes.txt of 11 December says the publish owns that page.
- `scripts/ownership.mjs` - the one reader: `--paths carry|carry?|protect|main|source|dir`,
  `--direction <path>`, `--has <path> <role>`.
- `scripts/check-ownership.mjs` - refuses an unknown direction, a duplicate path, a role no publisher
  consumes, a path that resolves on neither side, a dir or glob row that matches nothing, a mirror row
  without a sha, and a mirror-copies path without a row. 31 rows: 31 ok, existence checked 5 in the
  working tree and 26 against origin/main, 0 skipped.
- `scripts/mirror-copies.json` - 9 pairs; the `index.html` entry is gone (two different artefacts at
  one path is not a mirror).

## Still open: `!` versus "compare"

The old lists distinguish `!` ("main is the only copy: always taken, never compared") from a plain
entry ("main is authoritative: compare, take main's when the tree's is older"). `direction main`
collapses both. Proposal, not yet applied: a `carry!` modifier on the four rows that carry `!` today
(`forms/manifest.json`, `forms/state.json`, `forms/build.py`, `scholarships/refresh.py`).

## The three readers to switch, and the fourth thing that reads a list

1. `publish-cfroot.sh` - **already switched** (local file, not in the repository). It builds its
   `COLLECTOR_PREFIXES` / `COLLECTOR_EXCLUDES` / `COLLECTOR_MAIN_ONLY` arrays from
   `scripts/ownership.mjs` instead of parsing collector-owned.txt. Proven equivalent: 23 protect,
   26 main-only, and the only difference against the old text is `public/forms/files`, the row that
   outlived its directory.
2. `deploy-publish.sh` - **not switched.** It reads collector-owned.txt at line 317
   (`COLLECTOR_OWNED_FILE`) into `BOT_PATHS` at line 322 with `grep -vE '^\s*(#|$)'`, and its loop at
   line 375 strips the `!` and `?` prefixes itself:
   `case "$p" in '!'*) only=1; p=${p#!} ;; '?'*) p=${p#?} ;; esac`, and treats a trailing `/` as a
   directory rule. Switching it means: build `BOT_PATHS` from `--paths protect` with dir rows emitted
   as `path/`, keep the `!` marker on the four main-only paths (the loop branches on it at line 375),
   and delete the prefix stripping in the same edit.
3. `carry-collector-owned.sh` - **not switched, and it is the third reader.** It reads its own list
   (`deploy/collector-carry.txt`, `LIST=` at the top) with its own `?`/`!` parsing. Leaving it on the
   old list while switching the other two is the half-switch this whole change exists to end.
4. `scripts/collector-feed-compare.py` - reads the same list through the publisher, so it follows (2).

## Order for the next run

1. `deploy-publish.sh` `BOT_PATHS` onto the reader, prefix stripping removed with it.
2. `check-ownership.mjs` into `build:site` on both trees; run it on each and quote the exit code.
3. Delete both collector lists in the same commit.
4. One publish; served bytes before and after on both hosts. If the bytes move, stop - this commit is
   meant to change nothing a reader sees.
5. Commit B: enforce `protect` in `deploy-publish.sh` before `git add -A`, scoped so a page is refused
   for being older than the state it reports and never for differing; one log line naming the path,
   the page's stamp, the direction side's stamp, and the rule's file and line; no stamp or an
   unparsable one is refused, not passed.
