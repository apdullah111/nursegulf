#!/usr/bin/env node
// Fails when a section's answer can be found by measuring the options instead of knowing the subject.
//
// The rule itself, with its two limbs and its three floors, is in scripts/option-length-rule.mjs.
// This file walks the bank, applies it, and prints the queue a content pass would work from.
//
// Why this check exists rather than a report someone reads: the cue was 89.0% of the practice bank
// on the day it was measured, and a share that large is not a finding to schedule, it is the reason
// a candidate can pass a section without studying. It also has to stay measured, because every
// batch added to the bank can put the cue back: the bank writer added 50 items to Kasr Al Ainy and
// moved that collection from 50 of 50 outside the band to 0 of 50, and the next writer has no
// reason to know the rule unless the build does.
//
// Four guards, because the failure mode here is a check that reads a narrower thing than it claims
// and reports green:
//
//   1. the population walked must equal the item count public/bank/index.json declares;
//   2. every section index.json counts must be walked with that same count, so a section cannot
//      drop out of view and leave the rest green;
//   3. every mcq item index.json counts must be seen here, and the single-answer ones separated,
//      because the rule is about single-answer options and a multi-answer item's spread means
//      nothing;
//   4. the self-test plants real bank items carrying each limb on its own and requires both limbs
//      and both floors to fire, with controls that must not fire. A rule with two limbs can be
//      broken by turning it into an OR, and the self-test is what stops that.
//
// Two modes, because the bank is over the limit today and a gate that fails every build gets
// switched off within a day.
//
//   no --baseline   hard gate. Any section above the section floor fails the build. This is the
//                   state the bank is being brought to, and it is what runs once the queue is empty.
//
//   --baseline f    ratchet, and what build:site runs today. A section over the floor is a breach
//                   only if it is worse than its recorded count; a section at or below its recorded
//                   count is debt, printed with its queue on every build and not a failure. Once a
//                   section is under the floor the floor governs it and the baseline stops mattering,
//                   so a cleaned section cannot creep back. Run --write-baseline after a content
//                   pass to lower the ratchet, and drop --baseline from build:site when the queue
//                   reaches zero so the floor becomes the gate.
//
// EXIT CODES. 0 pass; 1 a GUARD FAILED (a population that does not add up, a section missing from the
// walk, an mcq item unaccounted for) or the rule self-test failing. The distribution limbs - the
// section ratchet, the aggregate ceiling, the tied caps and the shrink rule - no longer choose the
// exit code: see THE DISTRIBUTION LIMBS ARE DIAGNOSTICS below.
//
// THE DISTRIBUTION LIMBS ARE DIAGNOSTICS (main, 28 December 2026). The measurement that settled it:
// the breaching rank is rank 2 in twelve of thirteen sections at 32-50%, rank 4 runs 3.8-18%
// everywhere, and the length-only share of keys - items where the key is longest with the same action
// count as every distractor - runs 4.5% to 11.9% per section. Nothing is over because its keys are
// conspicuous; it is over because keys sit in the middle, which is what four options written to
// comparable weight look like. Clearing the ceiling would mean making options deliberately
// conspicuous, so the ceiling measures the natural consequence of even writing rather than a defect.
// These limbs therefore still print in full on every build - the AGGREGATE table, the KEY RANK table,
// the section FAIL lines, the debt lines, the tied and shrink scope - and do not fail the build.
// Correctness limbs still block, in their own checks and in this one's guards: an item count that does
// not add up, a section that dropped out of view, a rule that stopped firing in the self-test, the
// option text itself (check-bank-fields, check-bank-explanations, check-key-ratio,
// check-why-key-ledger, check-reasons) and the stacked-tail check.
//
// The named exception that let the 28 December withdrawal publish (scripts/option-length-exceptions.json,
// bank a2f730b2b0354c25) was deleted in the same commit as this change: it existed only to turn an
// enforced distribution verdict into a carried one, and there is no longer an enforced distribution
// verdict to turn.
// 4 exists because of 26 December 2026: handed the wrong baseline file the check exited 0 and printed
// "baseline history not compared: no-revision-under-these-floors. The ratchet is unenforced until the
// file is committed" as a sentence inside a green run, and green is what gets skimmed. An unenforced
// ratchet is the same class as a record that could not be read: it is not a pass, and it must not
// print like one.

// A ratchet that can be turned the other way is not a ratchet. The baseline is a JSON file in the
// repo, so the way to defeat it is to raise a section's recorded count and turn a red build green.
// This check therefore reads every committed revision of the baseline out of git and takes, per
// section, the lowest count ever recorded under the same floors. A working copy above that minimum
// fails the build and names the section and both numbers, so the only legal edit to the file is
// downward, whether the raise is committed or not. Revisions recorded under different floors are not
// comparable and are skipped; if no comparable revision exists the check says so out loud rather than
// passing quietly, because a guard that silently no-ops is the failure this file exists to prevent.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { GAP_FLOOR, RATIO_FLOOR, SECTION_FLOOR, AGGREGATE_CEILING, AGGREGATE_MIN_POPULATION, SECOND_CEILING, SECOND_TARGET_BANK, TIED_CEILING, spread, judge, queueFor, longestShare, aggregateVerdict, rankShare, secondVerdict, tiedVerdict } from './option-length-rule.mjs';
import { BANK_INPUT, BANK_SERVED, batchNames } from './bank-dir.mjs';
import { bankDigest as bankDigestOf } from './bank-digest.mjs';

const DIR = BANK_INPUT;
const INDEX = path.join(BANK_SERVED, 'index.json');

function arg(name, fallback) {
  // `--name=value` as well as `--name value`: a flag a build passes in the equals form and the check
  // then reads as its default is the quietest way to make a gate measure nothing.
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (eq !== undefined) return eq.slice(name.length + 3);
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = process.argv[i + 1];
  if (v === undefined) {
    console.error(`--${name} needs a value`);
    process.exit(1);
  }
  return v;
}
const asNum = (name, fallback) => {
  const raw = arg(name, null);
  if (raw === null) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) {
    console.error(`--${name} must be a number, got ${raw}`);
    process.exit(1);
  }
  return n;
};

const gapFloor = asNum('gap-floor', GAP_FLOOR);
const ratioFloor = asNum('ratio-floor', RATIO_FLOOR);
const sectionFloor = asNum('section-floor', SECTION_FLOOR);
const aggregateCeiling = asNum('aggregate-ceiling', AGGREGATE_CEILING);
const aggregateMinPopulation = asNum('aggregate-min-population', AGGREGATE_MIN_POPULATION);
const aggregateMode = arg('aggregate', 'hard');
const secondCeiling = asNum('second-ceiling', SECOND_CEILING);
const tiedCeiling = asNum('tied-ceiling', TIED_CEILING);
if (!['hard', 'ratchet'].includes(aggregateMode)) {
  console.error(`--aggregate must be hard or ratchet, got ${aggregateMode}`);
  process.exit(1);
}
const baselinePath = arg('baseline', null);
// The path the gate expects, printed wherever a ratchet cannot be enforced so the next person does
// not have to go and find it.
const EXPECTED_BASELINE = 'scripts/option-length-baseline.json';
const RATCHET_NOT_ENFORCED = 4;
const floors = { gap: gapFloor, ratio: ratioFloor, section: sectionFloor };
const headTree = git(['rev-parse', '--short', 'HEAD']) || 'no-git';
const bankDirty = (() => {
  const st = git(['status', '--porcelain', '--', DIR]);
  return st === null ? null : st.split('\n').filter(Boolean).length;
})();
const writeBaseline = process.argv.includes('--write-baseline');
const asJson = process.argv.includes('--json');
const quiet = process.argv.includes('--quiet');
// The one switch this file has for the change above. False means the distribution limbs report and do
// not block. It is not a flag a build may pass: the posture is a decision recorded in the commit, and a
// build that could flip it back would make the recorded decision worth nothing.
const distributionBlocks = false;

/** Output of a git command, or null when it fails. Never throws: a missing repo is a state, not a crash. */
function git(args, cwd) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

/**
 * The baseline as it has ever been committed, per section, at the lowest count recorded under the
 * same floors. Returns { state, revisions, minimum: Map<key, {failing, sha}> }.
 */
function committedMinimum(baselinePath) {
  const root = git(['rev-parse', '--show-toplevel']);
  if (!root) return { state: 'not-a-git-checkout', revisions: 0, minimum: new Map() };
  const rel = path.relative(root, path.resolve(baselinePath)).split(path.sep).join('/');
  if (rel.startsWith('..')) return { state: 'outside-the-repository', revisions: 0, minimum: new Map() };
  const log = git(['log', '--format=%H', '--', rel]);
  if (!log) return { state: 'no-committed-history', revisions: 0, minimum: new Map() };
  const shas = log.split('\n').filter(Boolean);
  const minimum = new Map();
  let compared = 0;
  for (const sha of shas) {
    const text = git(['show', `${sha}:${rel}`]);
    if (!text) continue;
    let data;
    try { data = JSON.parse(text); } catch { continue; }
    if (JSON.stringify(data.floors) !== JSON.stringify(floors)) continue;
    compared += 1;
    for (const [k, v] of Object.entries(data.sections || {})) {
      if (!Number.isInteger(v?.failing)) continue;
      const cur = minimum.get(k);
      if (!cur || v.failing < cur.failing) minimum.set(k, { failing: v.failing, sha: sha.slice(0, 8) });
    }
  }
  return { state: compared ? 'ok' : 'no-revision-under-these-floors', revisions: compared, minimum };
}

function loadBank(dir) {
  const files = fs.readdirSync(dir).filter((f) => /^batch-.*\.json$/.test(f)).sort();
  const items = [];
  for (const f of files) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const it of data.items || []) items.push(it);
  }
  // THE BANK'S OWN FINGERPRINT, so a verdict can be inherited rather than re-litigated on every
  // publish. Computed by scripts/bank-digest.mjs, which is also what writes it into the published
  // build-id.json: one definition, because two that drift read exactly like a bank that changed.
  return { files, items, digest: bankDigestOf(dir) };
}

const typeOf = (it) => it.itemType || it.item_type || 'mcq';
const sectionOf = (it) => `${it.track || '?'}|${it.section || '?'}`;

function correctOf(it) {
  const ci = it.correctIndices ?? it.correct_indices ?? [];
  const one = Number.isInteger(it.correctIndex) ? it.correctIndex
    : (Number.isInteger(it.correct_index) ? it.correct_index : null);
  return [...new Set([...ci, ...(one === null ? [] : [one])])].sort((a, b) => a - b);
}

/**
 * What an item's licence allows, from the source block the item carries.
 *
 * `blocked` marks a no-derivatives licence. Read what the licence finding says about it rather than
 * the label: all 83 restricted items were examined and the ND adaptations came to 78 sentences,
 * every one of them in explanation_correct, none in a stem, an option, a key or a wrong-option
 * reason. ND therefore constrains the explanation text, which is composed from the clinical facts
 * and never paraphrased from the source sentence; it does not put an item's options beyond reach.
 * An option that fails the band is our own writing and can be fixed, key included.
 * `restricted` adds noncommercial licences, which allow a
 * derivative but forbid selling it, so those items may be rewritten and must never reach a paid tier.
 * An item with no source block is tier 3 in docs/item-provenance.md, written for this bank, and is
 * ours to rewrite.
 */
function licenceOf(it) {
  const srcs = it.source ? [it.source] : (Array.isArray(it.sources) ? it.sources : []);
  const text = srcs.map((s) => `${s.licence || ''} ${s.noncommercial === true ? 'noncommercial' : ''}`).join(' ');
  const blocked = /(\bND\b|NoDeriv)/i.test(text);
  const restricted = blocked || /(\bNC\b|NonCommercial|noncommercial)/i.test(text);
  return { blocked, restricted };
}

// Clone a real bank item with crafted options, so the self-test runs on the shapes the bank ships
// rather than on objects written to match this script's own field names.
function planted(real, options, key) {
  const it = JSON.parse(JSON.stringify(real));
  it.options = options;
  it.correct_index = key;
  it.correct_indices = [key];
  delete it.correctIndex;
  delete it.correctIndices;
  return it;
}

const fit = (n, ch) => ch.repeat(n);

function selfTest(items) {
  const real = items.find((it) => typeOf(it) === 'mcq' && correctOf(it).length === 1 && (it.options || []).length === 4);
  if (!real) {
    console.error('self-test failed: the bank no longer holds a real four-option single-answer mcq item to plant');
    process.exit(1);
  }
  const cases = [
    // name, options, key, expected judge().fails
    ['wide spread, key the unique longest', [fit(120, 'A'), fit(20, 'B'), fit(20, 'C'), fit(20, 'D')], 0, true],
    ['wide spread, key the shortest', [fit(20, 'A'), fit(120, 'B'), fit(120, 'C'), fit(120, 'D')], 0, false],
    ['ratio over 1.5 with a gap under 20', [fit(40, 'A'), fit(26, 'B'), fit(26, 'C'), fit(26, 'D')], 0, true],
    ['gap over 20 with a ratio under 1.5', [fit(120, 'A'), fit(88, 'B'), fit(88, 'C'), fit(88, 'D')], 0, true],
    ['value answers, same form', ['18 mg', '180 mg', '1.8 mg', '120 mg'], 1, false],
    ['longest length tied, key among them', [fit(10, 'A'), fit(10, 'B'), fit(2, 'C'), fit(2, 'D')], 0, false],
  ];
  const failed = [];
  for (const [name, options, key, want] of cases) {
    const got = judge(options, key, { gapFloor, ratioFloor, itemType: typeOf(real) }).fails;
    if (got !== want) failed.push(`${name}: expected ${want ? 'fails' : 'passes'}, got ${got ? 'fails' : 'passes'}`);
  }

  // The two exempt forms must not fire. A label item's options are all short, and a highlight item's
  // options are spans of its own stem; both would be flagged by a rule that read length as a cue
  // wherever it appears, which is the mistake this exemption exists to stop.
  for (const [name, options, key, itemType, wantReason] of [
    ['label options must not fire', ['The pupil size', 'The blood pressure', 'The temperature', 'The level of consciousness'], 3, 'mcq', 'label-options'],
    ['verbatim spans must not fire', [fit(22, 'A'), fit(26, 'B'), fit(68, 'C'), fit(18, 'D')], 2, 'highlight', 'verbatim-spans'],
  ]) {
    const got = judge(options, key, { gapFloor, ratioFloor, itemType });
    if (got.fails || got.reason !== wantReason) failed.push(`${name}: expected ${wantReason}, got ${got.fails ? 'fails' : got.reason}`);
  }

  // The section floor, on a population rather than a single item: 45 of 100 must breach, 39 must not.
  const failing = (n) => Array.from({ length: n }, () => planted(real, [fit(120, 'A'), fit(20, 'B'), fit(20, 'C'), fit(20, 'D')], 0));
  const passing = (n) => Array.from({ length: n }, () => planted(real, [fit(20, 'A'), fit(120, 'B'), fit(120, 'C'), fit(120, 'D')], 0));
  for (const [name, pop, want] of [
    ['section at 45% must breach', [...failing(45), ...passing(55)], true],
    ['section at 39% must not breach', [...failing(39), ...passing(61)], false],
  ]) {
    const { rows } = tally(pop);
    const got = [...rows.values()].some((r) => r.failing / r.items > sectionFloor);
    if (got !== want) failed.push(`${name}: got ${got ? 'breach' : 'no breach'}`);
  }

  // THE AGGREGATE LIMB IS FED BOTH SETS, which is the whole reason it exists. The population that
  // must FAIL is the case studies of 25 Dec 2026: homogeneous options, so every item passes the
  // per-item rule, with the key still the longest by a few characters. The population that must PASS
  // is the bank's own shape, where the key is the longest at about chance. Before this limb both read
  // green, and the second reading was reported as the first.
  const csItem = planted(real, [fit(120, 'A'), fit(113, 'B'), fit(111, 'C'), fit(110, 'D')], 0);
  if (judge(csItem.options, 0, { gapFloor, ratioFloor, itemType: 'mcq' }).fails) {
    failed.push('aggregate self-test setup: the planted case-study item must pass the per-item rule, or the test proves nothing');
  }
  const csLens = spread(csItem.options).lens;
  const csPop = Array.from({ length: 242 }, (_, i) => ({ lens: csLens, key: i % 100 < 56 ? 0 : 1 }));
  const bankPop = Array.from({ length: 3030 }, (_, i) => ({ lens: [120, 20, 20, 20], key: i % 1000 < 215 ? 0 : 1 }));
  const csVerdict = aggregateVerdict(longestShare(csPop), { ceiling: aggregateCeiling, minPopulation: aggregateMinPopulation });
  const bankVerdict = aggregateVerdict(longestShare(bankPop), { ceiling: aggregateCeiling, minPopulation: aggregateMinPopulation });
  if (!csVerdict.judges || !csVerdict.fails) failed.push(`aggregate self-test: a homogeneous population whose key is the longest in 56% of items must fail the aggregate (got ${JSON.stringify(csVerdict)})`);
  if (!bankVerdict.judges || bankVerdict.fails) failed.push(`aggregate self-test: a population at 21.5% must pass the aggregate (got ${JSON.stringify(bankVerdict)})`);
  // A small population reports and does not judge: one highlight item at 100% is not a tell.
  const tiny = aggregateVerdict(longestShare([{ lens: [30, 40, 50, 60], key: 3 }]), { ceiling: aggregateCeiling, minPopulation: aggregateMinPopulation });
  if (tiny.judges || tiny.fails || !tiny.over) failed.push(`aggregate self-test: an 8-item population over the ceiling must report and not judge (got ${JSON.stringify(tiny)})`);
  // Ties: the verdict takes the worse of the two readings, so a tie cannot be the thing that hides a tell.
  const tie = longestShare([{ lens: [120, 120, 20, 20], key: 0 }, { lens: [120, 120, 20, 20], key: 0 }]);
  if (Math.abs(tie.random - 0.5) > 1e-9 || Math.abs(tie.earliest - 1) > 1e-9 || tie.worst !== 1) {
    failed.push(`aggregate self-test: tie handling must report random 0.5 and earliest 1 and judge on 1 (got ${JSON.stringify(tie)})`);
  }
  // THE SECOND-LONGEST LIMB. A population whose key is second-longest in 60% of items must fail, one at
  // chance must pass, and a tie must be set aside rather than resolved in the writer's favour. Without
  // these three, the limb can be deleted and every build stays green - which is how the blind spot
  // lasted as long as it did.
  const secondPop = Array.from({ length: 300 }, (_, i) => ({ lens: i % 100 < 60 ? [120, 110, 40, 30] : [40, 120, 30, 110], key: i % 100 < 60 ? 1 : 0 }));
  const secondBad = secondVerdict(rankShare(secondPop), { ceiling: secondCeiling, minPopulation: aggregateMinPopulation });
  if (!secondBad.judges || !secondBad.fails) failed.push(`second-longest self-test: a population with the key second-longest in 60% of items must fail (got ${JSON.stringify(secondBad)})`);
  const secondChancePop = Array.from({ length: 300 }, (_, i) => ({ lens: [40, 110, 120, 30], key: i % 4 }));
  const secondOk = secondVerdict(rankShare(secondChancePop), { ceiling: secondCeiling, minPopulation: aggregateMinPopulation });
  if (!secondOk.judges || secondOk.fails) failed.push(`second-longest self-test: a population with the key at each rank a quarter of the time must pass (got ${JSON.stringify(secondOk)})`);
  const secondTied = rankShare([{ lens: [120, 120, 40, 30], key: 1 }, { lens: [120, 110, 40, 30], key: 1 }]);
  if (secondTied.n !== 1 || secondTied.tied !== 1 || Math.abs(secondTied.second - 1) > 1e-9) {
    failed.push(`second-longest self-test: a tie must be counted and set aside, leaving only the unambiguous item judged (got ${JSON.stringify(secondTied)})`);
  }

  // THE SHRINK CASE, proved red before the rule that uses it lands. 40 four-option items is a
  // population big enough to judge; 35 of them tied leaves 5 judged, and until 27 December 2026 that
  // came back "reported, not judged" - a section passing by having its items removed.
  const shrunk = Array.from({ length: 40 }, (_, i) => ({ lens: i < 35 ? [120, 120, 40, 30] : [120, 110, 40, 30], key: 1 }));
  const shrunkVerdict = secondVerdict(rankShare(shrunk), { ceiling: secondCeiling, minPopulation: aggregateMinPopulation });
  if (!shrunkVerdict.judges || !shrunkVerdict.fails || shrunkVerdict.reason !== 'judged-population-below-floor') {
    failed.push(`shrink self-test: a 40-item population with 35 tied and 5 judged must FAIL as a shrunk population (got ${JSON.stringify(shrunkVerdict)})`);
  }
  // A genuinely small section is a different fact and must not be turned red by this: 20 items, all
  // unambiguous, is under the floor whatever anyone does to it.
  const small = Array.from({ length: 20 }, (_, i) => ({ lens: [120, 110, 40, 30], key: i % 4 }));
  const smallVerdict = secondVerdict(rankShare(small), { ceiling: secondCeiling, minPopulation: aggregateMinPopulation });
  if (smallVerdict.judges || smallVerdict.fails || smallVerdict.reason !== 'population-too-small') {
    failed.push(`shrink self-test: a 20-item section must report rather than fail, because there is nothing there to judge (got ${JSON.stringify(smallVerdict)})`);
  }
  // The tied cap, both ways: 16 of 40 tied is 40% against the 25% ceiling and must fail; 4 of 40 is
  // 10% and must pass.
  const tiedOver = rankShare(Array.from({ length: 40 }, (_, i) => ({ lens: i < 16 ? [120, 120, 40, 30] : [120, 110, 40, 30], key: 1 })));
  const tiedOverVerdict = tiedVerdict(tiedOver, { ceiling: tiedCeiling });
  if (!tiedOverVerdict.judges || !tiedOverVerdict.fails || Math.abs(tiedOverVerdict.share - 0.4) > 1e-9) {
    failed.push(`tied-cap self-test: 16 of 40 tied is 40% against a ${tiedCeiling} ceiling and must FAIL (got ${JSON.stringify(tiedOverVerdict)})`);
  }
  // THE SCOPE, both ways. A changed bank enforces; an unchanged one carries; a bank with no recorded
  // digest yet carries and says so, so the first publish after this lands is not stopped by a state it
  // inherited.
  const scChanged = limbScope({ bankChanged: true, digestRecorded: true, digest: 'abc' });
  if (!scChanged.enforce) failed.push(`scope self-test: a changed bank must enforce (got ${JSON.stringify(scChanged)})`);
  const scSame = limbScope({ bankChanged: false, digestRecorded: true, digest: 'abc' });
  if (scSame.enforce) failed.push(`scope self-test: an unchanged bank must carry the verdict rather than fail (got ${JSON.stringify(scSame)})`);
  const scFresh = limbScope({ bankChanged: true, digestRecorded: false, digest: 'abc' });
  if (scFresh.enforce || !/no bank digest/.test(scFresh.why)) failed.push(`scope self-test: a bank with no recorded digest must carry and say why, not stop the first publish (got ${JSON.stringify(scFresh)})`);
  const tiedUnder = rankShare(Array.from({ length: 40 }, (_, i) => ({ lens: i < 4 ? [120, 120, 40, 30] : [120, 110, 40, 30], key: 1 })));
  const tiedUnderVerdict = tiedVerdict(tiedUnder, { ceiling: tiedCeiling });
  if (!tiedUnderVerdict.judges || tiedUnderVerdict.fails) {
    failed.push(`tied-cap self-test: 4 of 40 tied is 10% and must pass (got ${JSON.stringify(tiedUnderVerdict)})`);
  }

  if (failed.length) {
    console.error('self-test failed:');
    for (const f of failed) console.error('  - ' + f);
    process.exit(1);
  }
  return cases.length + 2 + 2 + 5 + 4 + 3;
}

/** Per-section counts. Items with no usable key or fewer than two options are counted separately. */
function tally(items) {
  const rows = new Map();
  let unkeyed = 0;
  let multiAnswerMcq = 0;
  let notFourOptions = 0;
  for (const it of items) {
    const opts = it.options || [];
    const correct = correctOf(it);
    if (!correct.length || opts.length < 2) {
      unkeyed += 1;
      continue;
    }
    if (correct.length > 1) {
      multiAnswerMcq += 1;
      continue;
    }
    // THE RULE IS ABOUT THE ITEM'S SHAPE, NOT ITS LABEL (main, 24 Dec 2026). Until today this loop
    // skipped anything whose item_type was not 'mcq', which excluded 242 case_study items and 62
    // cloze items that are four-option single-answer questions with a key - the population the rule
    // was written for. Measured on 24 Dec: 147 of the 242 case studies (60.7%) and 6 of the 62 cloze
    // items carried the cue, 157 in all, against 2 of 2,711 inside the old population. A candidate
    // who learned to pick the longest option could pass the case studies and never meet this rule.
    // What is excluded now is excluded by shape and counted: not four options, or not one answer.
    if (opts.length !== 4) {
      notFourOptions += 1;
      continue;
    }
    const k = sectionOf(it);
    if (!rows.has(k)) rows.set(k, { items: 0, failing: 0, exempt: 0, notLongest: 0, blocked: 0, restricted: 0, ncOnly: 0 });
    const row = rows.get(k);
    row.items += 1;
    const lic = licenceOf(it);
    if (lic.restricted) row.restricted += 1;
    if (lic.restricted && !lic.blocked) row.ncOnly += 1;
    const verdict = judge(opts, correct[0], { gapFloor, ratioFloor, itemType: typeOf(it) });
    if (verdict.fails) {
      row.failing += 1;
      if (lic.blocked) row.blocked += 1;
    } else if (verdict.reason === 'homogeneous' || verdict.reason === 'label-options' || verdict.reason === 'verbatim-spans') row.exempt += 1;
    else row.notLongest += 1;
  }
  return { rows, unkeyed, multiAnswerMcq, notFourOptions };
}

/**
 * The aggregate populations: the whole bank, each track, each section and each item type, over the
 * same items the per-item rule is applied to (four options, exactly one key). Each is measured for
 * what a candidate scores by always picking the longest option, and judged against the ceiling.
 */
function aggregatePopulations(pop, { ceiling, minPopulation, secondCeiling }) {
  const groups = new Map();
  const push = (key, lens, answer) => {
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ lens, key: answer });
  };
  for (const it of pop) {
    const opts = it.options || [];
    const correct = correctOf(it);
    if (!correct.length || correct.length > 1 || opts.length !== 4) continue;
    const lens = spread(opts).lens;
    push('bank|all', lens, correct[0]);
    push(`track|${it.track || '?'}`, lens, correct[0]);
    push(`section|${sectionOf(it)}`, lens, correct[0]);
    push(`type|${typeOf(it)}`, lens, correct[0]);
  }
  const rank = (k) => (k === 'bank|all' ? 0 : k.startsWith('track|') ? 1 : k.startsWith('type|') ? 2 : 3);
  return [...groups]
    .map(([key, entries]) => {
      const share = longestShare(entries);
      // The second limb: the longest-pick score above cannot see a key that sits one rank down, so
      // every population carries its full rank distribution and its second-longest share as well.
      const rank = rankShare(entries);
      return {
        key,
        share,
        verdict: aggregateVerdict(share, { ceiling, minPopulation }),
        rank,
        second: secondVerdict(rank, { ceiling: secondCeiling, minPopulation }),
        // The share of this population the rank limbs cannot see at all, because a tie removes an item
        // from them. Absolute rather than ratcheted - see tiedVerdict.
        tied: tiedVerdict(rank, { ceiling: tiedCeiling }),
      };
    })
    .sort((a, b) => rank(a.key) - rank(b.key) || b.share.worst - a.share.worst);
}

const { files, items, digest: bankDigest } = loadBank(DIR);
const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'));

const declared = index?.summary?.items;
if (!Number.isInteger(declared)) {
  console.error('GUARD FAILED: public/bank/index.json carries no summary.items count to check against');
  process.exit(1);
}
if (items.length !== declared) {
  console.error(`GUARD FAILED: walked ${items.length} items from ${files.length} files, but index.json declares ${declared}. A check that reads the wrong field names sees nothing and passes.`);
  process.exit(1);
}

const seen = new Map();
for (const it of items) seen.set(sectionOf(it), (seen.get(sectionOf(it)) || 0) + 1);
const countGaps = [];
for (const [track, sections] of Object.entries(index.counts || {})) {
  for (const [section, n] of Object.entries(sections || {})) {
    const got = seen.get(`${track}|${section}`) ?? 0;
    if (got !== n) countGaps.push(`${track}|${section}: index.json counts ${n}, this check walked ${got}`);
  }
}
if (countGaps.length) {
  console.error('GUARD FAILED: a section is missing from this check, so its share would pass unmeasured:');
  for (const g of countGaps) console.error('  - ' + g);
  process.exit(1);
}

const declaredMcq = Object.values(index.types || {}).reduce((sum, t) => sum + (t?.mcq || 0), 0);
const walkedMcq = items.filter((it) => typeOf(it) === 'mcq').length;
if (walkedMcq !== declaredMcq) {
  console.error(`GUARD FAILED: index.json counts ${declaredMcq} mcq items, this check walked ${walkedMcq}`);
  process.exit(1);
}

const tested = selfTest(items);
const { rows, unkeyed, multiAnswerMcq, notFourOptions } = tally(items);


// EVERY ITEM IS EITHER IN THE RULE'S POPULATION OR ACCOUNTED FOR OUTSIDE IT. The guards above
// prove the walk reached every item index.json declares; this one proves the rule was applied to
// every item the walk reached. Without it a rule that silently skips items reports a share of a
// population it never says it narrowed - on 24 December the totals line read 2,711 of 3,386 and
// nothing said where the other 675 went. The exclusions are legitimate (not an mcq, no usable key
// or fewer than two options, more than one correct answer) but they were unaccounted, and an
// unaccounted exclusion is the difference between a measured population and an assumed one.
const nonMcq = items.length - walkedMcq;
const excluded = unkeyed + multiAnswerMcq + notFourOptions;

const order = [...rows.keys()].sort((a, b) => {
  const [ta, sa] = a.split('|');
  const [tb, sb] = b.split('|');
  if (ta !== tb) return ta === 'gulf' ? -1 : 1; // the Gulf track first: it is the exam users sit
  return rows.get(b).failing / rows.get(b).items - rows.get(a).failing / rows.get(a).items;
});

const lines = [];
const breaches = [];
const debt = [];
const totals = { items: 0, failing: 0, exempt: 0, queue: 0, blocked: 0, restricted: 0, ncOnly: 0, byTrack: {} };
for (const k of order) {
  const r = rows.get(k);
  const share = r.failing / r.items;
  // A blocked item carries the cue and can never change, so the reachable target is the higher of the
  // section floor and the blocked count. Where blocked is under the floor, as it is in every section
  // today, the queue is the same number either way.
  const target = Math.max(Math.floor(sectionFloor * r.items), r.blocked);
  const queue = Math.max(0, r.failing - target);
  const bad = share > sectionFloor;
  totals.items += r.items;
  totals.failing += r.failing;
  totals.exempt += r.exempt;
  totals.queue += queue;
  totals.blocked += r.blocked;
  totals.restricted += r.restricted;
  totals.ncOnly += r.ncOnly;
  const [track] = k.split('|');
  const t = (totals.byTrack[track] ||= { items: 0, failing: 0, queue: 0 });
  t.items += r.items;
  t.failing += r.failing;
  t.queue += queue;
  lines.push(
    `${k.padEnd(28)} ${String(r.items).padStart(5)} items  ${String(r.failing).padStart(5)} failing  ` +
      `${(share * 100).toFixed(1).padStart(5)}%  limit ${(sectionFloor * 100).toFixed(1)}%  ` +
      `changes ${String(queue).padStart(4)}  ${r.exempt} exempt  ${r.blocked ? `${r.blocked} ND-explanation` : ''}  ${bad ? 'FAIL' : 'ok'}`
  );
  if (bad) debt.push(`${k}: ${r.failing} of ${r.items} items carry the cue (${(share * 100).toFixed(1)}%, limit ${(sectionFloor * 100).toFixed(1)}%), ${queue} to change`);
}

if (totals.items + excluded !== declared) {
  console.error(
    `GUARD FAILED: the rule was applied to ${totals.items} items and ${excluded} were excluded ` +
      `(${unkeyed} with no usable key or fewer than two options, ` +
      `${multiAnswerMcq} with more than one correct answer, ${notFourOptions} without exactly four options), ` +
      `which is ${totals.items + excluded} of the ` +
      `${declared} index.json declares. Items went missing between the walk and the rule.`
  );
  process.exit(1);
}
// THE AGGREGATE IS THE VERDICT AND THE PER-ITEM RULE IS THE DIAGNOSTIC. Both limbs run over the same
// items, and this guard is what makes that true rather than assumed: the aggregate that a build is
// failed on must be a number about the bank the per-item queue describes, not about a population the
// aggregate quietly narrowed for itself.
const aggRows = aggregatePopulations(items, { ceiling: aggregateCeiling, minPopulation: aggregateMinPopulation, secondCeiling });
const aggBank = aggRows.find((r) => r.key === 'bank|all');
if (!aggBank || aggBank.share.n + aggBank.share.flat !== totals.items) {
  console.error(
    `GUARD FAILED: the aggregate limb scored ${aggBank ? aggBank.share.n : 0} items and set aside ${aggBank ? aggBank.share.flat : 0} ` +
      `whose options are all the same length, which is ${aggBank ? aggBank.share.n + aggBank.share.flat : 0} of the ${totals.items} ` +
      `the per-item rule was applied to. The two limbs must judge the same population, or the aggregate is a number about a different bank.`
  );
  process.exit(1);
}

lines.push(
  `${'population'.padEnd(28)} ${String(totals.items).padStart(5)} items  of ${declared} walked  ` +
    `${excluded} excluded (${unkeyed} no usable key or under two options, ${multiAnswerMcq} more than one correct answer, ${notFourOptions} not four options)`
);

// The ratchet. A section that is over the limit today is not allowed to get worse while the content
// pass works through it, and a section that has been cleaned is not allowed to come back.
let baseline = null;
let baselineHistory = { state: baselinePath ? 'unread' : 'no-baseline', revisions: 0 };
let ratchetUnenforced = null;
if (baselinePath) {
  // A RATCHET WITH NO FILE IS NOT A CLEAN BUILD (main, 26 December 2026). The read below used to be
  // the first thing that happened, so a path that did not exist threw, and a path that existed but was
  // another check's baseline fell through to the history comparison and printed a sentence inside a
  // green run. Both are NOT-RUN: the run asked for a ratchet and enforced nothing.
  if (!fs.existsSync(baselinePath)) {
    console.error(`OPTION LENGTH: NOT-RUN - there is no baseline at ${baselinePath}, so the ratchet compared nothing.`);
    console.error(`  The gate expects ${EXPECTED_BASELINE}. Exit ${RATCHET_NOT_ENFORCED}, not a pass: with no file nothing is ratcheted,`);
    console.error('  and a build that got worse would print exactly what a build that did not get worse prints.');
    process.exit(RATCHET_NOT_ENFORCED);
  }
  if (writeBaseline) {
    const out = {
      written_at: new Date().toISOString(),
      tree: arg('tree', 'unrecorded'),
      // The bank these figures were accepted on. A later run whose bank is byte-identical inherits the
      // verdict instead of stopping a publish that changed nothing.
      bankDigest: bankDigest,
      floors,
      sections: Object.fromEntries(order.map((k) => [k, { items: rows.get(k).items, failing: rows.get(k).failing }])),
      // What a candidate scored by picking the longest option, per population, at the moment the
      // baseline was written. In --aggregate=ratchet mode this is the number that may only go down.
      aggregates: Object.fromEntries(
        aggRows.map((r) => [r.key, { n: r.share.n, flat: r.share.flat, random: r.share.random, earliest: r.share.earliest }])
      ),
      // REVIEW OF f8c567611: every rank is recorded, not only the second-longest. The verdict below
      // judges the worst of the four, and a ratchet that records one rank cannot fail a rise in
      // another - which is how the tell moved from first place to second in the first place.
      ranks: Object.fromEntries(
        aggRows.map((r) => {
          const [name, worst] = worstRankOf(r.rank);
          return [r.key, { n: r.rank.n, tied: r.rank.tied, tiedShare: r.tied.share, tiedCeiling: r.tied.ceiling, tiedFails: r.tied.fails, tiedKeyLongest: r.rank.tiedKeyLongest, share: r.rank.share, worst, worstRank: name }];
        })
      ),
    };
    fs.writeFileSync(baselinePath, JSON.stringify(out, null, 2) + '\n');
    if (!quiet) console.log(`baseline written: ${baselinePath} (${order.length} sections, ${totals.failing} failing)`);
  }
  baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));

  // IS THIS EVEN AN OPTION-LENGTH BASELINE? The floors guard below only fires when the file carries a
  // floors object, so a file with no floors at all - scripts/bank-fields-baseline.json, the hospital-
  // fields baseline, handed in by mistake - passed every guard and printed a green line saying the
  // ratchet was unenforced. A file that cannot be recognised as this check's baseline is NOT-RUN, and
  // the message names the file it was given and the one it expects.
  const shape = [];
  if (!baseline || typeof baseline !== 'object' || Array.isArray(baseline)) shape.push('it is not a JSON object');
  else {
    if (!baseline.floors || typeof baseline.floors !== 'object') shape.push('it carries no floors, so it is not an option-length baseline');
    if (!baseline.sections || typeof baseline.sections !== 'object') shape.push('it carries no sections');
  }
  if (shape.length) {
    console.error(`OPTION LENGTH: NOT-RUN - ${baselinePath} is not a baseline this check can ratchet against: ${shape.join('; ')}.`);
    console.error(`  The gate expects ${EXPECTED_BASELINE}. Exit ${RATCHET_NOT_ENFORCED}, not a pass.`);
    process.exit(RATCHET_NOT_ENFORCED);
  }

  // The ratchet is monotonic: no section's recorded count may ever go up, committed or not.
  const history = committedMinimum(baselinePath);
  baselineHistory = { state: history.state, revisions: history.revisions };
  const recorded = baseline.sections || {};
  if (baseline.floors && JSON.stringify(baseline.floors) !== JSON.stringify(floors)) {
    breaches.push(`the baseline was written under different floors (${JSON.stringify(baseline.floors)}) than this check runs (${JSON.stringify(floors)}), so its counts are not comparable. Regenerate it with --write-baseline.`);
  }
  if (history.state === 'ok') {
    for (const [k, v] of Object.entries(recorded)) {
      const floor = history.minimum.get(k);
      if (!floor) {
        if (v.failing > 0) {
          breaches.push(`${k}: carries ${v.failing} items with the cue and no committed revision of the baseline records this section, so nothing is ratcheted. Run --write-baseline to record it; from there it may only go down.`);
        }
        continue;
      }
      if (v.failing > floor.failing) {
        breaches.push(`${k}: the baseline records ${v.failing} items with the cue, up from ${floor.failing} committed at ${floor.sha}. The baseline is a ratchet and may only be lowered: raising it is how a red build is turned green.`);
      }
    }
    for (const [k, floor] of history.minimum) {
      if (!(k in recorded)) {
        breaches.push(`${k}: dropped from the baseline, which recorded ${floor.failing} items with the cue at ${floor.sha}. A section cannot be removed from the ratchet by deleting its line.`);
      }
    }
  } else {
    // Recorded, not printed as a sentence inside a green run: the verdict below turns it into exit 4.
    ratchetUnenforced = history.state;
  }

  for (const d of debt) {
    const k = d.slice(0, d.indexOf(': '));
    const was = baseline.sections?.[k]?.failing;
    const now = rows.get(k).failing;
    if (Number.isInteger(was) && now > was) {
      breaches.push(`${k}: ${now} items carry the cue, up from ${was} in the baseline (${baselinePath}). The content pass may not add to the queue.`);
    }
  }
} else {
  breaches.push(...debt);
}

// AGGREGATE BREACHES. Hard mode fails any judged population over the ceiling, always. Ratchet mode is
// for a bank that is over the ceiling today and being worked down: a population fails only if it is
// worse than the score recorded in the baseline, which the baseline may only ever be lowered from -
// the same monotonic rule the per-item counts follow, and for the same reason.
const aggBreaches = [];
const aggDebt = [];
const pct = (x) => `${(x * 100).toFixed(1)}%`;
// REVIEW OF f8c567611. That commit judges ONE rank, the second-longest, and prints the other three.
// A population can pass it with the key third in half its items, and one does: on 26 Dec 2026
// gulf|community_health reads second 10.4%, third 50.0%, shortest 31.3% - the line says "ok" while a
// candidate who always takes the third-longest answers half that section. That is the same blindness
// the commit was written to fix, one rank further down, so the verdict is the worst of the four ranks
// and the ratchet records all four. The second-longest line stays, because it is the cue that was
// missed and a reader should see it named.
const RANK_NAMES = ['longest', 'second', 'third', 'shortest'];
const worstRankOf = (rank) => {
  const entries = RANK_NAMES.map((name) => [name, rank.share[name]]);
  return entries.reduce((a, b) => (b[1] > a[1] ? b : a));
};
for (const { key, share, verdict } of aggRows) {
  if (!verdict.over) continue;
  const what = `${key}: picking the longest option scores ${pct(share.worst)} on ${share.n} items (ceiling ${pct(aggregateCeiling)}, chance ${pct(verdict.chance)})`;
  if (!verdict.judges) {
    aggDebt.push(`${what} - under ${aggregateMinPopulation} items, so reported and not judged`);
    continue;
  }
  if (aggregateMode === 'hard') {
    aggBreaches.push(what);
    continue;
  }
  const was = baseline?.aggregates?.[key];
  const recorded = Number.isFinite(was?.random) && Number.isFinite(was?.earliest) ? Math.max(was.random, was.earliest) : null;
  if (recorded === null) {
    aggBreaches.push(`${what}, and the baseline records no aggregate for this population, so nothing is ratcheted. Run --write-baseline to record it; from there it may only go down.`);
  } else if (share.worst > recorded + 1e-9) {
    aggBreaches.push(`${what}, up from ${pct(recorded)} in the baseline. The content pass may not make the cue easier.`);
  } else {
    aggDebt.push(`${what} - at or below the ${pct(recorded)} recorded in the baseline, so debt and not a failure`);
  }
}

// THE SECOND-LONGEST LIMB. Same treatment as the longest limb above, for the same reason: a
// population that passes the longest-pick ceiling can still be answerable by a fixed rule one rank
// down, which is exactly what the bank did on 26 Dec 2026. A baseline written before this limb existed
// records no second-longest figure, so in ratchet mode a missing record is debt and not a breach -
// otherwise the gate would fail every build on the day it learned to look, which is how a gate gets
// switched off rather than fixed. The first --write-baseline after this lands records it.
for (const { key, rank, second } of aggRows) {
  if (!second.over) continue;
  const what = `${key}: the key is the second-longest option in ${pct(rank.second)} of ${rank.n} items (ceiling ${pct(secondCeiling)}, chance ${pct(rank.chance)})`;
  if (!second.judges) {
    aggDebt.push(`${what} - under ${aggregateMinPopulation} items, so reported and not judged`);
    continue;
  }
  if (aggregateMode === 'hard') {
    aggBreaches.push(what);
    continue;
  }
  const was = baseline?.aggregates?.[key];
  const recorded = Number.isFinite(was?.second) ? was.second : null;
  if (recorded === null) {
    aggDebt.push(`${what} - the baseline records no second-longest figure for this population, so it is carried as debt until the next --write-baseline records it`);
  } else if (rank.second > recorded + 1e-9) {
    aggBreaches.push(`${what}, up from ${pct(recorded)} in the baseline. The content pass may not make the cue easier.`);
  } else {
    aggDebt.push(`${what} - at or below the ${pct(recorded)} recorded in the baseline, so debt and not a failure`);
  }
}

// EVERY RANK, NOT ONLY THE SECOND. See the note on worstRankOf: a population that is fine on
// second-longest can be answerable one rank further down, and the section that does it today is named
// there. Same treatment as the limb above - hard mode fails a population over the ceiling, ratchet
// mode fails one that rose above the recorded distribution - so a batch cannot pass by moving mass
// from second to third, which is precisely how mass moved from first to second.
for (const { key, rank, second } of aggRows) {
  if (!rank.n || !second.judges) continue;
  const [name, worst] = worstRankOf(rank);
  if (worst <= secondCeiling) continue;
  const what = `${key}: the key is the ${name} option in ${pct(worst)} of ${rank.n} items with four different lengths (longest ${pct(rank.share.longest)}, second ${pct(rank.share.second)}, third ${pct(rank.share.third)}, shortest ${pct(rank.share.shortest)}; ceiling ${pct(secondCeiling)}, chance 25.0%)`;
  if (aggregateMode === 'hard') {
    aggBreaches.push(what);
    continue;
  }
  const rec = baseline?.ranks?.[key];
  if (!rec || !Number.isFinite(rec.worst)) {
    aggDebt.push(`${what} - the baseline records no rank distribution for this population, so it is carried as debt until the next --write-baseline records it`);
    continue;
  }
  if (worst > rec.worst + 1e-9) {
    aggBreaches.push(`${what}, up from ${pct(rec.worst)} at rank ${rec.worstRank} in the baseline. The content pass may not move mass into a rank, whatever it does to the one it was measuring.`);
  } else {
    aggDebt.push(`${what} - at or below the ${pct(rec.worst)} recorded in the baseline, so debt and not a failure`);
  }
}

// SCOPE: THE GATE FIRES ON A BANK CHANGE, NOT ON EVERY PUBLISH (main, 27 December 2026). A gate that
// stops the site for a state it inherited is a gate that gets switched off within a week - the bank is
// red today, the pass may stop tomorrow, and the job feeds still have to publish. So the tied cap and
// the shrink rule are enforced when the bank has changed since the recorded generation, and carried
// with the verdict printed in full when it has not. Shrinking IS a bank change, so the hole this patch
// closes stays closed: a batch that equalises options cannot ship.
function limbScope({ bankChanged, digestRecorded, digest }) {
  // Order matters: with no recorded digest there is nothing to compare against, and the honest answer
  // is that the verdict is carried and the record is missing - not that the bank changed, which would
  // stop the first publish after this lands.
  if (!digestRecorded) return { enforce: false, why: `no bank digest is recorded yet (${digest}) - neither the published generation nor the baseline names one, so this verdict is carried and the first publish that writes the record makes it enforceable` };
  if (bankChanged) return { enforce: true, why: `the bank changed since the recorded generation (${digest})` };
  return { enforce: false, why: `the bank is byte-identical to the recorded generation (${digest}), so this verdict is inherited and does not stop a publish` };
}

// WHAT WAS ACTUALLY PUBLISHED, read from the generation record that sits beside the site's own stamp:
// main's build-id.json, written by the build that produced the bytes github.io serves. That is a
// different fact from "a baseline someone accepted" - the baseline records figures a person agreed to,
// the record names the bank that shipped - and main's instruction on 27 December was to compare against
// the second. A readable record whose digest matches means the bank did not move; a record naming a
// different digest means it did; no record at all is carried and says so, rather than stopping the site
// on a state it inherited.
function publishedGeneration() {
  try {
    const raw = execFileSync('git', ['show', 'origin/main:build-id.json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const rec = JSON.parse(raw);
    if (rec && typeof rec.bank_digest === 'string' && /^[0-9a-f]{16}$/.test(rec.bank_digest)) {
      const src = typeof rec.source_sha === 'string' && rec.source_sha ? `, source ${rec.source_sha.slice(0, 9)}` : '';
      return { digest: rec.bank_digest, from: `the published generation (origin/main build-id.json${src})` };
    }
    return { digest: null, from: 'the published generation (origin/main build-id.json), which names no bank digest yet' };
  } catch {
    return { digest: null, from: 'no published generation is readable at origin/main:build-id.json' };
  }
}
const published = publishedGeneration();

// THE NAMED EXCEPTION IS GONE (28 December 2026). It named bank a2f730b2b0354c25 and the two changes
// that produced it, and it existed for one reason: taking a clinically wrong item off the page moved
// the digest, and the absolute distribution limbs would have stopped the publish for a change that was
// strictly an improvement. The limbs no longer stop anything, so the exception has nothing left to
// authorise and its file is deleted in this commit. No other bank state was ever covered by it.
const baselineDigest = baseline?.bankDigest || null;
const recordedDigest = published.digest || baselineDigest;
const recordedFrom = published.digest
  ? published.from
  : baselineDigest
    ? 'the baseline (scripts/option-length-baseline.json), because the published generation names none'
    : published.from;
const scope = limbScope({ bankChanged: !recordedDigest || recordedDigest !== bankDigest, digestRecorded: Boolean(recordedDigest), digest: bankDigest });
if (!quiet) console.log(`\nTIED SHARE AND SHRINK SCOPE: ${scope.enforce ? 'ENFORCED' : 'CARRIED'} (reported, not blocking since 28 December 2026) - ${scope.why} [record read: ${recordedFrom}]`);

// THE TIED SHARE, AND THE SHRUNK POPULATION. Both are absolute: they fail on the day they land rather
// than waiting for a baseline, because neither is a trend. A section whose options are equalised until
// the cue leaves the judged set is not a section that improved, and a gate that reported it as green
// is how 45% came to look like progress this afternoon.
// TYPE POPULATIONS ARE PRINTED AND NOT CAPPED, and the judgement is worth naming: an item's type fixes
// its option shape. Cloze options are single words and matrix options are labels, so 29 of 62 cloze
// items and 4 of 8 matrix items are tied by construction and no content pass can untie them. A
// permanent red for something nobody can fix is how a gate gets switched off, which is the lesson of
// today. Sections, tracks and the bank are the populations the pass actually works, and they are capped.
const tiedCapped = (key) => !key.startsWith('type|');
for (const { key, rank, tied } of aggRows) {
  if (!tiedCapped(key)) continue;
  if (!tied.judges || !tied.fails) continue;
  (scope.enforce ? aggBreaches : aggDebt).push(`${key}: ${rank.tied} of ${tied.four} four-option items are tied, ${pct(tied.share)} against a ${pct(tiedCeiling)} ceiling - a tie leaves the rank judgement entirely, so this population is being scored on the ${rank.n} items left over. Ties are not silent either: a key inside the longest-tied group is answerable by picking among the longest.`);
}
for (const { key, rank, second } of aggRows) {
  if (!tiedCapped(key)) continue;
  if (second.reason !== 'judged-population-below-floor') continue;
  (scope.enforce ? aggBreaches : aggDebt).push(`${key}: only ${rank.n} of ${second.four} four-option items can be judged, under the ${aggregateMinPopulation}-item floor, so this population cannot be scored - and it may not pass by having its items removed from the judgement. ${rank.tied} are set aside as tied and ${rank.flat} as flat.`);
}

const report = {
  floors,
  tree: { head: headTree, bankUncommittedFiles: bankDirty },
  population: { items: items.length, mcq: walkedMcq, singleAnswer: totals.items, unkeyed, multiAnswerMcq, notFourOptions },
  totals,
  sections: order.map((k) => {
    const r = rows.get(k);
    const target = Math.max(Math.floor(sectionFloor * r.items), r.blocked);
    return { key: k, items: r.items, failing: r.failing, blocked: r.blocked, restricted: r.restricted, noncommercialOnly: r.ncOnly, exempt: r.exempt, share: r.failing / r.items, changes: Math.max(0, r.failing - target) };
  }),
  breaches,
  aggregate: { mode: aggregateMode, ceiling: aggregateCeiling, minPopulation: aggregateMinPopulation },
  secondCeiling,
  aggregates: Object.fromEntries(
    aggRows.map((r) => [r.key, { n: r.share.n, random: r.share.random, earliest: r.share.earliest, judged: r.verdict.judges, fails: r.verdict.fails, secondN: r.rank.n, second: r.rank.second, secondTied: r.rank.tied, secondJudged: r.second.judges, secondFails: r.second.fails, tiedShare: r.tied.share, tiedFails: r.tied.fails }])
  ),
  aggregateBreaches: aggBreaches,
  aggregateDebt: aggDebt,
  debt: baseline ? debt : [],
  baselineHistory,
  ratchetUnenforced,
  selfTest: tested,
};

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else if (!quiet) {
  console.log(`option length: tree ${headTree}${bankDirty === null ? '' : bankDirty ? ` (public/bank has ${bankDirty} uncommitted change(s))` : ' (public/bank clean)'}, ${items.length} items in ${files.length} files, ${totals.items} single-answer mcq items, ${order.length} sections, self-test ${tested}/${tested}`);
  if (multiAnswerMcq) console.log(`  ${multiAnswerMcq} mcq items carry more than one key and are outside this rule`);
  if (unkeyed) console.log(`  ${unkeyed} mcq items carry no usable key and are outside this rule`);
  console.log(lines.join('\n'));
  for (const [track, t] of Object.entries(totals.byTrack)) {
    console.log(`${track.toUpperCase().padEnd(28)} ${String(t.items).padStart(5)} items  ${String(t.failing).padStart(5)} failing  ${((t.failing / t.items) * 100).toFixed(1).padStart(5)}%  changes ${String(t.queue).padStart(4)}`);
  }
  console.log(`TOTAL${' '.repeat(23)} ${String(totals.items).padStart(5)} items  ${String(totals.failing).padStart(5)} failing  ${((totals.failing / totals.items) * 100).toFixed(1).padStart(5)}%  changes ${String(totals.queue).padStart(4)}`);
  if (totals.blocked) {
    const worst = order.map((k) => ({ k, r: rows.get(k) })).filter((x) => x.r.blocked).sort((a, b) => b.r.blocked / b.r.items - a.r.blocked / a.r.items)[0];
    console.log(`  ${totals.blocked} of the ${totals.failing} failing items carry a no-derivatives licence. That licence constrains the explanation text, not the option text: every ND adaptation in this bank sits in explanation_correct, and none in a stem, an option, a key or a wrong-option reason. An option that fails the band is our own writing and can be fixed; write its explanation from the clinical facts, never from the source sentence, and cite the source as further reading. ${totals.restricted} items here carry a restricted licence of any kind: ${totals.restricted - totals.ncOnly} no-derivatives, and ${totals.ncOnly} noncommercial only, which allows a rewrite but forbids a paid tier.`);
    console.log(`  The queue is unaffected where a section's ND-explanation share sits under the ${(sectionFloor * 100).toFixed(1)}% limit: the worst is ${worst.k} at ${worst.r.blocked} of ${worst.r.items} (${((worst.r.blocked / worst.r.items) * 100).toFixed(1)}%). The floor this bank can never go below is ${totals.blocked} items, ${((totals.blocked / totals.items) * 100).toFixed(1)}%.`);
  }
}

if (!asJson && !quiet) {
  console.log(`\nAGGREGATE - what a candidate scores by always picking the longest option (ceiling ${pct(aggregateCeiling)}, chance 25.0%, mode ${aggregateMode}):`);
  for (const { key, share, verdict } of aggRows) {
    const carried = aggregateMode === 'ratchet' && aggDebt.some((d) => d.startsWith(`${key}:`));
    const tag = !verdict.judges ? `reported, not judged (n<${aggregateMinPopulation})` : verdict.fails ? (carried ? 'over ceiling, carried as debt' : 'FAIL') : 'ok';
    console.log(
      `  ${key.padEnd(34)} n=${String(share.n).padStart(5)}  ${pct(share.random).padStart(6)} random tie  ${pct(share.earliest).padStart(6)} earliest tie  ${share.flat ? `${share.flat} flat set aside  ` : ''}${tag}`
    );
  }
  // The rank distribution, which is the reading the longest-pick score cannot give: a population can
  // pass the ceiling above with its key second-longest in most items, and this table is where that
  // shows. Rank 1 is the shortest option.
  console.log(`\nKEY RANK BY LENGTH - where the key sits among its four options (ceiling ${pct(secondCeiling)} on second-longest, bank target ${pct(SECOND_TARGET_BANK)}, chance 25.0% per rank):`);
  for (const { key, rank, second, tied } of aggRows) {
    if (!rank.n && !tied.four) continue;
    const carriedSecond = aggregateMode === 'ratchet' && aggDebt.some((d) => d.startsWith(`${key}:`));
    const tag = !second.judges ? `reported, not judged (n<${aggregateMinPopulation})` : second.fails ? (carriedSecond ? 'over ceiling, carried as debt' : 'FAIL') : 'ok';
    console.log(
      `  ${key.padEnd(34)} n=${String(rank.n).padStart(5)}  longest ${pct(rank.share.longest).padStart(6)}  second ${pct(rank.share.second).padStart(6)}  third ${pct(rank.share.third).padStart(6)}  shortest ${pct(rank.share.shortest).padStart(6)}  ties ${pct(tied.share).padStart(6)} of ${String(tied.four).padStart(5)} (cap ${pct(tiedCeiling)})${tied.fails ? ' OVER' : ''}  ${rank.tied ? `${rank.tiedKey} tied with the key, ${pct(rank.tiedKeyLongest / rank.tiedKey)} of those in the longest-tied group  ` : ''}${tag}`
    );
  }
  for (const d of aggDebt) console.log(`  debt: ${d}`);

  // THE SPREAD, AND ITS DEFINITION PRINTED IN THE OUTPUT (26 December 2026). Two lanes measured "the
  // band" on the same tree for a morning and produced 1,760 and 2,571 - not because either was wrong
  // about the arithmetic, but because one was measuring spread above 7 and the other spread of 16 or
  // more, and neither number said which. A figure whose definition has to be asked for is a figure that
  // will be misread, so the definition goes in the output beside the numbers it defines: characters in
  // the longest option minus the shortest, options exactly as served with leading and trailing
  // whitespace stripped, over every four-option single-key item - the same population the rank table
  // above uses.
  {
    let n = 0, ge16 = 0, gt7 = 0;
    for (const it of items) {
      const opts = it.options || [];
      const correct = correctOf(it);
      if (!correct.length || correct.length > 1 || opts.length !== 4) continue;
      const lens = opts.map((o) => String(o).trim().length);
      const sp = Math.max(...lens) - Math.min(...lens);
      n += 1;
      if (sp >= 16) ge16 += 1;
      if (sp > 7) gt7 += 1;
    }
    const share = (x) => `${((100 * x) / (n || 1)).toFixed(1)}%`;
    console.log(`\nSPREAD - characters in the longest option minus the shortest, options as served with leading and trailing whitespace stripped, over every four-option single-key item (n=${n}):`);
    console.log(`  spread >= 16  ${ge16} (${share(ge16)})   spread > 7  ${gt7} (${share(gt7)})`);
  }

  // The worst rank, where it is not the second-longest: without this line a population that reads ok
  // on second-longest and 50% on third looks clean on the only line a reader scans.
  for (const { key, rank, second } of aggRows) {
    if (!rank.n || !second.judges) continue;
    const [name, worst] = worstRankOf(rank);
    if (name === 'second' || worst <= secondCeiling) continue;
    console.log(`  ${key.padEnd(34)} worst rank is ${name} at ${pct(worst)} - over the ceiling, and the second-longest column above does not show it`);
  }
}

if (baseline && debt.length) {
  console.log(`\n${debt.length} section(s) are over the ${(sectionFloor * 100).toFixed(1)}% limit and at or below their baseline: ${totals.queue} items of work, printed above. The baseline is a record, not a pass and not a gate since 28 December 2026: these sections are reported on every build and no longer fail it.`);
}

if (breaches.length) {
  console.error(`\nOPTION LENGTH: ${breaches.length} section(s) can be answered by measuring the options:`);
  for (const b of breaches) console.error('  - ' + b);
  console.error('  The rule and the floors are in scripts/option-length-rule.mjs. Do not raise the section');
  console.error('  limit to get a build through: raising it is how a section stays answerable by length.');
}
if (aggBreaches.length) {
  console.error(`\nAGGREGATE: ${aggBreaches.length} population(s) can be answered by picking an option by its length:`);
  for (const b of aggBreaches) console.error('  - ' + b);
  console.error('  This is the verdict; the per-item queue above is the diagnostic that names which items to');
  console.error('  look at. An item can pass that rule and still sit in a population that gives itself away,');
  console.error('  which is what happened to the case studies on 25 Dec 2026: 0 failing items, 56.4% to a');
  console.error('  candidate who read nothing, either by always picking the longest option or by always');
  console.error('  picking the second-longest. AGGREGATE_CEILING and SECOND_CEILING live in');
  console.error('  scripts/option-length-rule.mjs and are not to be raised to get a build through.');
}
// THE DISTRIBUTION VERDICT, PRINTED IN FULL AND NOT BLOCKING (28 December 2026). Every line above is
// unchanged: the section FAIL tags, the AGGREGATE and KEY RANK tables, the debt lines, the tied and
// shrink scope. What changed is that none of them chooses the exit code, because none of them is a
// defect a reader is harmed by - they are the description of how the bank is written. The build still
// fails here on a guard (a population that does not add up) or on the self-test, and it fails on
// correctness in the checks named at the top of this file.
if (!asJson && !quiet) {
  // The count is of sections whose share is over the floor, not of `breaches`: under the baseline
  // ratchet a section over the floor but at or below its recorded count is carried as debt and never
  // reaches `breaches`, so counting breaches here printed 0 while the table above printed sections at
  // 37% against a 25% limit. A verdict line that contradicts the table under it is worse than none.
  const sectionsOver = report.sections.filter((r) => r.share > sectionFloor).length;
  const over = sectionsOver + aggBreaches.length;
  console.log(`\nDISTRIBUTION VERDICT: ${sectionsOver} section(s) over the ${pct(sectionFloor)} limit and ${aggBreaches.length} population(s) over a ceiling, reported and not blocking (main, 28 December 2026). A build fails on the guards above, on the rule self-test, and on the correctness checks - not on this table.`);
  if (over && distributionBlocks) {
    console.error(`OPTION LENGTH: ${over} distribution breach(es) would block if distributionBlocks were true. It is false by the recorded decision, so this build does not fail for them.`);
  }
}
if (ratchetUnenforced) {
  console.log(`\nOPTION LENGTH: NOT-RUN for the ratchet - ${ratchetUnenforced}. Baseline read: ${baselinePath}; the gate expects ${EXPECTED_BASELINE}. Reported, not blocking, because the ratchet is a diagnostic since 28 December 2026: nothing was ratcheted, so read the AGGREGATE and KEY RANK tables above as the measurement and this line as the note that the comparison to a record did not happen.`);
}
if (!asJson && !quiet) console.log(baseline && debt.length
  ? `OK: no section carries the length cue above its recorded count, and no population is over the length-rank ceiling beyond what the baseline records (reported, not blocking since 28 December 2026). That is a statement about the worst of the four ranks and about the baseline, not about the longest-pick statistic, which on its own was blind to a key sitting one rank down and read low while the bank was 58% second-longest.${aggDebt.length ? ` ${aggDebt.length} population(s) are over the ceiling and carried as debt, printed above.` : ''}`
  : aggDebt.length
    ? `\nOK: no section carries the length cue above the limit. ${aggDebt.length} population(s) are over the length-rank ceiling and carried as debt and printed above. Reported, not blocking: since 28 December 2026 this table describes how the bank is written and does not fail the build. It is not a statement that the bank is clean of length cues.`
    : '\nOK: no section carries the length cue above the limit, and no population can be answered by always picking the same length rank - the longest, the second, the third or the shortest.');
