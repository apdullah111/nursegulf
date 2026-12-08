# NurseGulf

**The source is on the `source` branch.** The default branch is the built site that GitHub Pages
serves, so a checkout of it has no `src/` and no `scripts/` and looks like the source is missing.
Work on `source`, and read `scripts/routes.mjs` before adding a page: a page the build writes but the
route lists do not name fails the build, and so does the reverse.

- `BUILD.md` - how the build runs and what it refuses to ship.
- `COUPLINGS.md` - the constants that must not drift between the site and the account layer.
- `SUITES.md` - the checks, what each one asserts, and what each one cannot see.
