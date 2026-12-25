# NurseGulf practice load: change plan (source branch `source`, e4a0ee4)

## Where the 4.9s comes from (measured, live e6f419d)
- 39 requests, 1,315 KB gz, 4,595 KB decoded. Question on screen 4,851 / 4,991 / 5,310 ms (median 4,991).
- Exam wave (11 chunks) 1,824 -> ~5,400 ms. Question at 4,851 ms. **Exam wave gates the first question.**
- Review wave (11 chunks, rationale) 5,1xx -> 7,349 ms. Does not gate the question; competes for the link.
- index.json 17 KB, ends 7,515 ms (does not gate the question).

## Source facts
- src/bank.ts:212-213  import.meta.glob for ./generated/bank/exam-group-*.ts and review-group-*.ts
- src/bank.ts:216-222  preloadBank(): keys.sort() + Promise.all over all 11 exam groups, memoised in `bundled`.
- src/bank.ts:247-263  preloadReview(): second Promise.all over all 11 review groups, memoised in `reviewPromise`.
- src/bank.ts:206-211  comment states the intent: "the picker preloads them the moment it mounts, which is what makes Start a read instead of a fetch".
- src/main.tsx:31-41    chunkFailureScreen(): the "did not finish loading / newer version published" copy.
- src/main.tsx:25-30    RELOAD_STAMP / RELOAD_WINDOW_MS 10000: reload-once mechanism for genuine stale deploys.
- One rejected import poisons the shared promise -> whole practice route shows chunkFailureScreen().

## The trade being reversed (write this next to the code, not only here)
Today the picker preloads every group the moment it mounts, and that is deliberate: it makes Start a
read instead of a fetch, so the second click is instant. Option 2 spends that: Start becomes a fetch on
a section that has not been opened yet. The second click gets slower, the first one stops being four
seconds of nothing. That is the whole justification, and a reviewer who does not see it written beside
the loader will read the change as a regression the first time Start feels slow.

## Two loaders, two decisions
- Exam wave (11 chunks): gates the first question. This is what option 2 changes.
- Review wave (11 chunks, rationale): starts ~5.1s, ends ~7.3s, gates nothing, only competes for the
  link. When rationale should be fetched (a student wants it right after answering, not before) is a
  separate decision and is NOT part of this change.

## Confirmed by source read (this replaces the original item 1)
- src/bank.ts:189 loadBankSummary() reads only bank/index.json (comment at :150).
- src/App.tsx:455 the app sets `bank` from loadBankSummary().
- src/App.tsx:606-607 picker = trackSections(track) from taxonomy + sectionCounts(bank, track) on that manifest.
- src/App.tsx:492 loadBank() separately; :1315 `bank.items.length ? bank : await loadBank()`.
=> The picker is ALREADY metadata-driven. No picker change is needed; item 1 is dropped.
=> Per-section counts are not rendered in the UI (only "All sections": 1,260 on gulf, matches index.json
   standalone.gulf), so a twelve-row rendered comparison is impossible by construction.

## Separate defect found while confirming (not part of this change)
Switching track with a section selected calls go('practice', <old track's section id>), which does not
exist on the new track: the practice view renders "No items in this section yet / This section is waiting
for its first batch" and the picker is not rendered in that state, so there is no way back except nav.
Fallback to All sections on track change would fix it. Measured: gulf 'management' -> NCLEX-RN.

## Change set (approved direction: option 2)
1. (dropped - picker already reads the manifest; see above)
2. preloadBank() -> per-track, per-section entry point, memoised per section, resolving only the groups covering the chosen section. Keep `bundled` for the all-groups path only if something still needs it.
3. Split the error path: a failed bank chunk -> "a chunk failed, retry"; chunkFailureScreen()/reload-once stays for genuine stale deploys (vite:preloadError on a route).
4. Independent defect, same file: any single chunk failure kills the whole practice page because one rejection poisons the shared promise.

## Baseline warning (read before you run the gate)
A clean build of this source does not reproduce the bytes live serves. Unmodified source at e4a0ee4
builds to assets/index-D3Rt9OdT.js; the site serves assets/index-DOIEJb1s.js. They are different builds
of the same tree, so the live bytes are not a baseline: a before/after that straddles them measures the
build environment as much as the change, and it will read clean and confident and be wrong.
Before = unmodified source build. After = changed source build. Same machine, same serving, same profile,
three runs each, spread reported. The live site is a sanity check that the build behaves like it, nothing more.

## Regroup done, loader not wired (state at 11:29)
scripts/bank-bundle.mjs now emits 12 (track, section) groups plus src/generated/bank/groups.ts
(GROUP_OF_SECTION: raw "track|section" -> group number, GROUP_COUNT). Verified: all 12 sections
match index.json item-for-item. src/generated is gitignored; it is rebuilt by build:site.
Trap for the loader: GROUP_OF_SECTION keys are RAW section values ("gulf|adult", "nclex|pharm"),
while the app's sectionId is the taxonomy id. Map through sectionMeta(track, raw).id before comparing,
or nclex sections silently load the wrong group. Group number N = the NN in exam-group-NN.ts, and
exam/review share the number, so a section's review entries sit in review-group-NN.ts.

## Harness trap (cost two runs)
npm run build:site regenerates dist/ from public/jobs, wiping any live manifest copied in for testing.
The page then correctly says the list is not published. Copy the live jobs/manifest.json and
jobs/countries/<CC>.json into dist/jobs AFTER every build, as part of the run.

## Gate (unchanged)
12 rows (gulf: adult, maternal_child, fundamentals, management; nclex: physiological_adaptation, pharm, risk_potential, safety_infection_control, management_of_care, health_promotion, psychosocial, basic_care) each a question on screen or a fail; usable-question median over 3 runs, same profile (390x844, DPR3, mobile, Slow 4G 1.6/0.75, 150ms, cache off, 4x CPU); picker-ready vs chunk wave; failed-chunk message test; stale-deploy message test.
