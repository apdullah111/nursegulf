#!/usr/bin/env node
/**
 * The count line on /documents/ names every state a card can be in, so the states have to add up
 * to the total. A line that reads "66 documents, 63 verified, 2 open" with one card unaccounted for
 * says something false, and it said it for a while before anyone added it up.
 *
 * usage: check-documents-states.mjs [manifest.json]
 */
import fs from 'node:fs';

const file = process.argv[2] || 'public/documents/manifest.json';
const m = JSON.parse(fs.readFileSync(file, 'utf8'));
const docs = m.documents || [];
const by = {};
for (const d of docs) by[d.status] = (by[d.status] || 0) + 1;
const sum = Object.values(by).reduce((a, b) => a + b, 0);
const declared = m.counts || {};
const declaredSum = Object.values(declared).reduce((a, b) => a + b, 0);
const problems = [];
if (sum !== docs.length) problems.push(`states add up to ${sum}, not ${docs.length}`);
if (declaredSum !== docs.length) problems.push(`manifest counts add up to ${declaredSum}, not ${docs.length}`);
for (const k of new Set([...Object.keys(by), ...Object.keys(declared)])) {
  if ((by[k] || 0) !== (declared[k] || 0)) problems.push(`state "${k}": ${by[k] || 0} cards, counts say ${declared[k] || 0}`);
}
if (problems.length) {
  console.error(`check-documents-states: FAILED - ${problems.join('; ')}`);
  process.exit(1);
}
console.log(`check-documents-states: ${docs.length} documents, states ${JSON.stringify(by)} add up`);
