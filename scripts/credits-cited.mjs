#!/usr/bin/env node
/**
 * Write the credits page's cited-documents rows once, at build time, so the page does not ship the
 * interview bank to read them.
 *
 * THE FAULT THIS EXISTS FOR (26 December 2026). src/Credits.tsx imported the whole generated interview
 * bank - 2.1 MB of JSON - and called citedDocuments(BANK) at module scope to produce a list of a few
 * dozen rows. Every visitor to /credits/ therefore downloaded and parsed the entire bank to render a
 * table the build could have written for them: measured on the served bytes that day, the credits
 * chunk was 2,155,177 bytes decoded, 433,333 on the wire, and the route's largest paint was 4,120 ms
 * against 3,500 ms for every other route. The same shape as 13 December, when App.tsx imported the
 * credits page statically and the whole site paid for it.
 *
 * The rule itself does not move: citedDocuments() still lives in scripts/credits-sources.mjs and is
 * still the one reader the prerender uses. This writes its output for the page to import, so the page
 * and the served HTML cannot disagree about the rows.
 *
 * usage: node scripts/credits-cited.mjs [--dry]
 */
import fs from 'node:fs';
import path from 'node:path';
import { citedDocuments } from './credits-sources.mjs';

const BANK = path.join('src', 'generated', 'interview-bank.json');
const OUT = path.join('src', 'generated', 'credits-cited.json');
const DRY = process.argv.includes('--dry');

const bank = JSON.parse(fs.readFileSync(BANK, 'utf8'));
const rows = citedDocuments(bank);
const text = JSON.stringify(rows) + '\n';

if (DRY) {
  console.log(`credits-cited: ${rows.length} row(s), ${Buffer.byteLength(text)} bytes, not written (--dry)`);
} else {
  fs.writeFileSync(OUT, text);
  console.log(`credits-cited: ${rows.length} row(s) from ${BANK} -> ${OUT} (${Buffer.byteLength(text)} bytes)`);
}
