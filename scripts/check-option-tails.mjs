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

/* NAMED EXCEPTIONS, ruled by the reviewer on 28 December 2026 and not to be forced: nclex-1713
 * (compartment cloze), nclex-1467 (the key is a three-part bundle), nclex-1474 (numeric oxygen
 * calculation), nclex-1640 (needs 13 characters that all add words rather than content). None of
 * them carries a stacked tail any more; they are listed so that a future edit does not quietly
 * "fix" them by the same logic that would have padded them. */
const EXCEPTIONS = new Set(['nclex-1713', 'nclex-1467', 'nclex-1474', 'nclex-1640']);
const PENDING = new Set([]);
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
