# NurseGulf

**The source is on the `source` branch.** The default branch is the built site that GitHub Pages
serves, so a checkout of it has no `src/` and no `scripts/` and looks like the source is missing.
Work on `source`, and read `scripts/routes.mjs` before adding a page: a page the build writes but the
route lists do not name fails the build, and so does the reverse.

- `BUILD.md` - how the build runs and what it refuses to ship.
- `COUPLINGS.md` - the constants that must not drift between the site and the account layer.
- `SUITES.md` - the checks, what each one asserts, and what each one cannot see.

## The build's order is part of its checks

A guard tests the tree as it stands when the guard runs, and the build keeps writing after that. A
check placed before the last step that writes the file it reads is a check on a tree nobody will
serve: it passes, and the file it passed on is rewritten two steps later.

The example, 22 December 2026. A batch of six items landed with a manifest that disagreed with its own
batch files: `public/bank/index.json` declared 3,368 items while the tree held 3,374. Fourteen checks
had passed on that commit. The manifest had been rewritten after them by `scripts/bank-counts.mjs`,
counting `src/generated/bank`, whose groups had not been rebuilt since the new batch file arrived. The
count guards (`check-bank-stem-counts`, `check-duplicate-stems`) walk the batch files and compare the
total to `summary.items`; they are right, and they ran before the step that overwrote the number they
read. The build stopped only because one later guard walked the same files again.

What that changed: `bank-counts.mjs` now checks its own source. If the emitted groups' item ids do not
match the batch files it rebuilds them once and re-checks, and if they still disagree it exits non-zero
without writing a manifest. A step that writes a file from a source it has not verified should not be
able to write it at all.

The same week produced the same fault inside a gate rather than in the build order. `bank_tell_gate.py`'s
refusal branch read a variable that was only assigned on one of its two input paths, so a `--batch` run
that reached the rank limit died with `UnboundLocalError` - exit 1 with no verdict, which the publisher
reads as "a gate that could not answer". It could not fire while the floor was eight items and every
batch was six, so it survived; it surfaced the moment the floor came down to three. A refusal branch
that can only die is not a refusal, and the constant that hid it was the only thing keeping it alive.

The same rule applied to writers that ship a blank file: `scripts/write-guard.mjs` refuses to write
empty content, and `scripts/empty-write-test.mjs` proves the refusal and that each wired writer goes
through it. `check-no-empty-files` still runs at step 0 for the committed tree, but it no longer has to
be the only thing between a failed write and a blank page on the site.

The question to ask of any new step is not only what it writes, but which checks read that file
before this step runs - and if the answer is none, the step is unchecked rather than checked.
`SUITES.md` says what each check asserts and never when it runs, so the order has to be read off the
script list in `package.json` rather than remembered.

A commit that changes a pinned file carries its pin in the same commit, and the pin is part of the
change rather than a follow-up to it: `scripts/check-pin-same-commit.mjs` reads the commits on every
push to source, and `scripts/check-mirror-copies.mjs` reads the tree before every build.

A workflow file is the same shape one step further out: a push runs the pushed ref's copy and a
schedule runs the default branch's, so `check-workflow-mirror.mjs` refuses a push whose copy of a
workflow differs from main's - and the mirror therefore has to land on main before the publish that
carries it can pass the CI gate. That is not a deadlock, it is the order: source first, main's mirror
naming the source commit, then the publish.
