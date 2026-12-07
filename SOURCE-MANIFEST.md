# Source manifest

- Archive: nursegulf-source-2d3f1a.zip
- Live site commit: 1f28c20 on apdullah111/nursegulf (GitHub Pages, https://apdullah111.github.io/nursegulf/),
  deployed 7 December 2026. Commit message: "build 9afa9b52: bank 3054 items (Gulf 1300, NCLEX 1754), sign-in entry in nav".
- This archive carries four pathway pages (Egypt, Saudi SNLE, US NCLEX-RN, sitting the NCLEX in India),
  real paths instead of hash routes, per-route titles and descriptions, a generated sitemap and robots
  file, and a prerender step that writes real HTML for the hub and the four pathway pages plus
  dist/404.html. The build command is now `npm run build:site`, which build-zip.sh runs. It carries everything in that live build - the 3,054-item bank
  (101 batches), the Sign in entry in the header and in the More sheet, and the account gate off
  (GATE_EVERY_ACTION = false in public/auth/ng-auth.js) - plus three changes not yet deployed: case
  objects for gulf-case-005 to gulf-case-008 (written from their existing items), the case library
  filtered to the selected track with a subtitle derived from the sets on screen, and Gulf case sets
  running in the general exam shell instead of being refused by the SNLE shell.
- Counts: 3,054 items, Gulf 1,300 / NCLEX 1,754, 43 case objects (35 six-screen NCLEX sets, 4 Gulf sets
  at four screens and 4 Gulf sets at six screens).
- Built at: 7 December 2026, Cairo time
- App version: package.json 1.0.0
- Contents: full editable tree - src/, public/, scripts/, index.html, package.json,
  package-lock.json, vite config, postcss config, tsconfig, build-zip.sh, BUILD.md, this manifest.
- Excluded: node_modules (restore with npm ci), dist/ and dist-variant/ (build output), the .mjs
  screenshot harnesses and debug.html used while building, and every build zip.
- Secrets: none. public/auth/config.js contains the Supabase project URL and the publishable (anon) key,
  which are public by design and protected by row level security. No service-role key, no personal access
  token, no .env file, no user data is present in this archive.
- Data: public/bank holds the 101 batch files and index.json (3,054 items). public/jobs and
  public/scholarships hold the last generated feed snapshots; the deploy side refreshes those.
