#!/usr/bin/env node
/* The inline bank summary, held to the manifest on disk and to its ceiling.

     node scripts/bank-inline-test.mjs

   Every served page carries this JSON, so a field that grows with the bank costs the whole site. The
   module's comment has claimed since it was written that scripts/bank-inline-test.mjs holds it to the
   manifest; there was no such file until now, which made the claim another comment asserting a check.

   What it holds:
     * the real manifest on disk produces a tag under the ceiling, and reports the number
     * the tag carries no `topics`, the key that made it 78,817 bytes
     * the tag's key set is exactly INLINE_KEYS, so a new manifest field cannot arrive in 49 pages
     * a manifest whose kept keys are inflated makes the ceiling fire, so the ceiling is a check
     * a manifest missing some keys does not throw
*/
import fs from 'node:fs';
import { INLINE_KEYS, INLINE_TAG_CEILING, inlineSummary, inlineSummaryTag } from './bank-inline.mjs';

const fails = [];
const check = (what, cond, detail) => { if (!cond) fails.push(what + (detail ? ' - ' + detail : '')); };

const manifest = JSON.parse(fs.readFileSync('public/bank/index.json', 'utf8'));
const tag = inlineSummaryTag(manifest);
check('the real manifest is under the ceiling', tag.length <= INLINE_TAG_CEILING, tag.length + 'B');
check('the real manifest is far under it, not just inside', tag.length < INLINE_TAG_CEILING / 2, tag.length + 'B');
check('the tag carries no topics', !tag.includes('"topics"'));
const kept = Object.keys(inlineSummary(manifest)).sort();
check('the tag carries exactly the keys the loader reads', JSON.stringify(kept) === JSON.stringify([...INLINE_KEYS].filter((k) => manifest[k] !== undefined).sort()), kept.join(','));

const inflated = JSON.parse(JSON.stringify(manifest));
inflated.summary = { sections: Array.from({ length: 400 }, (_, i) => ({ id: 'section-' + i, topics: 'x'.repeat(60) })) };
let threw = null;
try { inlineSummaryTag(inflated); } catch (e) { threw = e.message; }
check('an inflated key makes the ceiling fire', !!threw && threw.includes('over the'), threw ? threw.slice(0, 60) : 'no throw');
check('the failure names the key that grew', !!threw && threw.includes('summary'), threw ? threw.slice(0, 120) : '');

const partial = { counts: manifest.counts };
check('a manifest with only some keys does not throw', inlineSummaryTag(partial).length > 0);

console.log('bank-inline: tag ' + tag.length + ' bytes of a ' + INLINE_TAG_CEILING + '-byte ceiling, ' +
  (manifest.files || []).length + ' manifest files');
if (fails.length) {
  console.error('bank-inline: ' + fails.length + ' check(s) failed');
  for (const f of fails) console.error('  - ' + f);
  process.exit(1);
}
console.log('bank-inline: 7 checks pass');
