# Test suites

Browser-driven checks, run against a built `dist`. They are not part of the build; they exist to
prove the exam shells behave the way the real clients do.

## Running them

    npm run build:site
    rm -rf /tmp/liveB && cp -a dist /tmp/liveB
    NO_GATE=1 ROOT=/tmp/liveB node .swapserver.mjs &      # serves /nursegulf/ on :4180
    node .nclex.mjs                                       # and the rest, one at a time

Refresh `/tmp/liveB` after **every** build. It is a copy of `dist`, not a symlink, so a stale copy
will make these suites lie about code you just wrote.

## The account gate: it is built, and it is off

The gate exists and is disarmed. `public/auth/ng-auth.js` sets three flags at the top of its
interaction section:

    var GATE_ON = false;        /* no click is intercepted, for anyone */
    var ANON_FREE_CAP = false;  /* no ten-item allowance, no wall */
    var GATE_SIM = false;       /* the simulator plays signed out */

With those three values **every control on every page works for a visitor who has not signed in**,
the exam shells included: an anonymous click on Start begins a sitting. An account is optional, and
what it adds is that the device's answers travel with the person: `ng-auth.js` merges the local
store into the account on sign-in. Nothing on the site is paywalled.

`NO_GATE=1` therefore has nothing left to disarm. It stays in `.swapserver.mjs` because it is
harmless and because turning `GATE_ON` back on is one line, and on that day the suites would need it
again. Nothing about the switch ships: it lives in a test-only file.

If you change those flags, change this section in the same commit. A fresh agent that tests against
a gate which is not there draws the wrong conclusion about everything downstream, and that is
exactly what this paragraph is here to prevent.

## What each suite covers

| File | Covers |
| --- | --- |
| `.nclex.mjs` | the NCLEX driver: geometry, counter, gutter, Next-only navigation, the Response Required guard, 360 fit |
| `.suite2.mjs` | the SNLE shell, resume/reload behaviour, exam-route overlay absence, separation between the two shells |
| `.nclexcase.mjs` | case sets inside the NCLEX driver: case chip, exhibit tabs, counter, 360 fit |
| `.calctest.mjs` | the on-screen calculator |
| `.practice.mjs` | the practice drill: answering, Next/Previous, section chooser |
| `.finishreal.mjs` | Finish Section through both confirms to the break, at 360 |
| `.pauseexit3.mjs` | leaving a running exam: the control, its contrast and target, the confirm, pause-vs-abandon, from a mock and from a case |
| `.leavecheck.mjs` | the confirm copy in both shells, read from the elements rather than a truncated blob |
| `.nextgen.mjs` | next-gen item types inside the NCLEX shell: cloze, highlight, matrix, bowtie, the chrome around them, Response Required on an unanswered one, 360 fit |
| `.scoree2e.mjs` | that the next-gen items actually score, with a deliberately wrong answer as the control |
| `.scoreall.mjs` | the scoring paths no render suite touched: mcq right and wrong, multiple-response above and below the half mark, a case screen both ways |
| `.banksweep.mjs` | every item in the bank, no browser: does the correct answer score at all |

### .nextgen.mjs — next-gen item types in the NCLEX driver (25 checks)

Cloze, highlight, matrix and bowtie now render inside the NCLEX shell through the shared
`ItemView`; single-answer and multiple-response items keep the shell's own measured markup.
This suite starts its own `vite dev` server on :5179 (a drawn simulation is random, so reaching
a specific item type needs the dev-only `?item=` hook in App.tsx) and blocks the two gate scripts
at the request layer, the same intent as `NO_GATE=1` for the dist server. It checks that each
widget renders, that the shell chrome around it is unchanged, that answering satisfies Next,
that an unanswered next-gen item still raises Response Required, and that nothing scrolls
sideways at 360px. Run: `node .nextgen.mjs` (no server needed; it starts one).

### .scoree2e.mjs — do the next-gen items actually score? (6 checks)

Answers a cloze, a highlight, a matrix and a bowtie correctly through the interface, finishes the
attempt and reads the recorded score, then answers a highlight wrongly as a control so "scores"
cannot mean "always right". This exists because a highlight item looked finished and could not
score: its answer is a set of picked segments, and `isCorrect` had no case for it, so it fell
through to the single-number branch and every attempt came back a miss. Presentation and scoring
are two different things and only one of them shows on screen.
Run: `node .scoree2e.mjs` (starts its own dev server on :5181).

### .scoreall.mjs — the scoring paths the render suites never touched (7 checks)

Before this, no suite asserted a recorded score for any item type: the render suites proved an item
appeared, and scoring was only ever read by hand. This suite answers an mcq right and wrong, a
multiple-response item three ways (all correct, two of three above the half mark, one right and two
wrong floored to zero), and a case_study screen right and wrong, finishing each attempt and reading
the score the app recorded. Run: `node .scoreall.mjs` (starts its own dev server on :5182).

### .banksweep.mjs — can every item in the bank score at all? (whole bank, no browser)

Builds the answer the interface would produce for the correct choice on every item and asks whether
that answer scores, mirroring the app's own accessors rather than re-reading the JSON by eye. It
found 30 matrix items whose rows name the correct column ("Registered nurse") instead of numbering
it; Number("Registered nurse") is NaN, NaN never equals the column a candidate picked, and those
items could never be scored correct. After matrixRows learned to resolve a name against the table's
own columns, the sweep reports 0. Run: `node .banksweep.mjs`. It also lists cloze items with no
blank marker in the stem (21), which is a copy defect, not a scoring one.

## Two ways a probe lies, both seen here

- **`textContent` reads hidden text.** A label that is `display:none` still appears in
  `textContent`, so it reports things like "Exit examExit". Use `innerText`, and check the measured
  box, before believing a label is duplicated.
- **A truncated blob cannot prove a sentence is missing.** Reading the dialog's `innerText` cut to
  200 characters put the abandonment sentence past the cut and made it look absent. Read the
  element that holds the sentence.

## The ICU simulator's acceptance suites are not in this tree

A previous branch (`sim-icu-room`) documented five simulator checks: `probe-targets.mjs`,
`sim-shelf-drag.mjs`, `sim-pass-360.mjs`, `sim-chest-test.mjs` and `sim-adjust-test.mjs`. None of
the five was ever committed, on any branch, so a command in this document that runs them would fail
with "no such file". They are named here so nobody looks for them twice, and so whoever rebuilds
them knows what they were for: every tappable thing at 360 measured at 44 px with its gaps, the
cupboard dragged with touch events only, the heavy profile at 360 on Slow 3G with a 4x CPU, chest
amplitude at rest and in VF, and the five minutes between propofol adjustments.

Two rules from that branch are worth keeping because they are about measuring, not about files:

- **A control inside a collapsed drawer still has a layout rectangle**, and "found in the DOM" is
  not "reachable". A pass that reports a control working has to say how it was reached: opened,
  scrolled, tapped or dragged.
- **Serve the build gzipped when measuring weight or timing.** An uncompressed local server makes
  this site look about four times heavier than it is: 1,322 KB on disk is 421 KB on the wire, and
  24 seconds of load time is 8.
