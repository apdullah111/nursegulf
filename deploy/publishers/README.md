# The publisher scripts, copied in

These three scripts run the publish and live outside git, in `/downloads/` and `/downloads/nightly/`
on the operator's machine. Nothing in the repository could diff them, revert them or recover them, and
the only copy of a proposed change to one of them existed in `/tmp`.

They are committed here as COPIES. The live files remain the ones that run; these are the recovery
point and the thing a review can read. A change to a publisher is made here first, reviewed as a diff,
and then applied to the live file - and the report says whether the two are the same bytes.

- `publish-cfroot.sh` - the pages.dev half: syncs the build into the cf-root tree, carries
  collector-owned paths from main, builds, and commits.
- `deploy-publish.sh` - the github.io half: builds the deploy tree, takes main's forms page, runs the
  two-phase push, then calls the cf-root half.
- `carry-collector-owned.sh` - carries collector-owned paths from main into a build tree before a
  build. It reads its own list, which is the third reader the ownership migration has to switch.

They are here rather than templated because they contain no credentials: the only machine-specific
fact is the SSH key path, `$HOME/.ssh/nursegulf_pages`, which is a path and not a secret. The absolute
`/downloads/...` paths are the operator's layout and are the reason the copies are not runnable from a
checkout.
