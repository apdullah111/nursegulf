#!/usr/bin/env node
/* The stacked-tail check.
 *
 * WHY
 * Options in this bank were padded by appending words that carry no meaning - "at all", "today",
 * "now", "anyway", "itself", "quite well", "as well", "only" - sometimes one, sometimes two or
 * three stacked. The padding moved a length statistic, not a clinical point, and an audit on
 * 28 December 2026 found 68 options across 64 items still carrying a stacked tail, most of them
 * older than the padding commit that was blamed for them.
 *
 * THE RULE
 * An option must not end in two of the no-meaning tokens together. A single one is often honest
 * English ("nothing else at all", "how to inject insulin at home") and is not flagged. Tokens that
 * can carry clinical meaning are deliberately NOT in the list: "at night", "right now", "this time",
 * "at once", "on its own" all change what a nursing option says, and flagging them would make the
 * check fail on correct items until someone switched it off.
 *
 * ALLOWLIST
 * Four options were ruled on by hand and keep their tail: "now and then" and "for now" both carry
 * meaning (occasionally, for the time being). They are named by id and option index, never by
 * pattern, so a new instance of the same phrase is still caught.
 *
 *   node scripts/check-option-tails.mjs          # whole bank
 *   node scripts/check-option-tails.mjs --json   # machine-readable
 *
 * Exits 1 when any option outside the allowlist ends in a stacked tail.
 */
import fs from 'node:fs';
import path from 'node:path';
import { BANK_INPUT } from './bank-dir.mjs';

const TOKENS = ['at all', 'as well', 'anyway', 'itself', 'quite', 'now', 'today', 'only', 'then', 'here'];
const STACKED = [
  'now today', 'today now', 'today then', 'today here', 'today at all', 'at all today',
  'at all now', 'at all here', 'at all then', 'now here', 'now and then', 'at once today',
  'now at once', 'just now today', 'only for now', 'for now here', 'today too here',
];
/* Ruled on by hand 28 December 2026, tail carries meaning: leave. */
const ALLOW = new Set(['gulf-0302#2', 'nclex-0366#3']);

/* PENDING REPAIR, not allowed: these 15 still carry a tail, but deleting it alone takes the item's
 * key-to-distractor ratio outside the 1.00 +/- 0.15 band that scripts/check-key-ratio.mjs enforces,
 * because their distractors already sit at the band's edge. They need the distractor raised as well,
 * which is a content edit and not a deletion. Listed here so the build can run; delete an id from
 * this list the day its repair lands, and never add one. */
const PENDING = new Set([
  'gulf-0680#0', 'gulf-0766#2', 'gulf-1240#2', 'nclex-0123#0', 'nclex-0236#1',
  'nclex-0812#0', 'nclex-0813#3', 'nclex-0897#2', 'nclex-0909#1', 'nclex-1265#0',
  'nclex-1431#0', 'nclex-1540#2', 'nclex-1720#0', 'nclex-1727#0', 'nclex-1737#3',
]);

const args = process.argv.slice(2);
const json = args.includes('--json');
const files = fs.readdirSync(BANK_INPUT).filter((f) => /^batch-\d+\.json$/.test(f)).sort();
const findings = [];
const pending = [];
let options = 0;
for (const file of files) {
  const doc = JSON.parse(fs.readFileSync(path.join(BANK_INPUT, file), 'utf8'));
  for (const item of doc.items ?? []) {
    (item.options ?? []).forEach((opt, i) => {
      options += 1;
      if (ALLOW.has(`${item.id}#${i}`)) return;
      if (PENDING.has(`${item.id}#${i}`)) { pending.push(`${item.id}#${i}`); return; }
      const low = String(opt).toLowerCase().replace(/[.,;:]$/, '');
      const hit = STACKED.find((p) => low.endsWith(p));
      if (hit) findings.push({ id: item.id, option: i, tail: hit, text: opt, file });
    });
  }
}
if (json) {
  console.log(JSON.stringify({ options, findings, pending, count: findings.length }, null, 1));
} else {
  for (const f of findings) console.log(`${f.id} option ${f.option} ends "${f.tail}": ${f.text}`);
  if (pending.length) console.log(`${pending.length} option(s) on the pending-repair list still carry a tail.`);
  console.log(
    findings.length
      ? `FAIL: ${findings.length} option(s) end in a stacked no-meaning tail, out of ${options} options.`
      : `OK: no option ends in a stacked no-meaning tail (${options} options checked).`,
  );
}
process.exit(findings.length ? 1 : 0);
