#!/usr/bin/env node
/* Proves the site cannot accept a card number.

   The rule is not "we do not currently ask for a card". It is that the site never holds card data,
   so no page may be shaped to receive it: the money moves at a provider's page, or by transfer.
   A comment saying so is not a control, because the next person to add a form will not read it.

   So this walks every served file and fails on an input that is asking for card data. The check is
   deliberately blunt: a field named for a card number, a security code or a card expiry is a
   finding wherever it appears, and the fix is to delete it rather than to rename it. */
import fs from 'node:fs';
import path from 'node:path';

const roots = ['src', 'public'];
const exts = new Set(['.html', '.tsx', '.ts', '.js', '.mjs', '.jsx', '.css']);
const findings = [];

/* autocomplete values the browser reserves for payment instruments. */
const AUTOCOMPLETE = /\bautocomplete\s*=\s*["']?(cc-number|cc-csc|cc-exp|cc-exp-month|cc-exp-year|cc-name|cc-type)\b/i;
/* names and ids that can only be asking for a card. */
const NAME = /\b(?:name|id|placeholder|aria-label)\s*=\s*["'][^"']*(card[\s_-]?number|cardnumber|cc-?num|cvv|cvc|security code|card[\s_-]?expir)/i;
/* the same, as a JS property or query. */
const PROP = /\.(cardNumber|card_number|cvv|cvc|securityCode|pan)\b/;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'vendor' || entry.name === 'generated') continue;
      walk(full);
      continue;
    }
    if (!exts.has(path.extname(entry.name))) continue;
    const text = fs.readFileSync(full, 'utf8');
    text.split('\n').forEach((line, i) => {
      if (AUTOCOMPLETE.test(line) || NAME.test(line) || PROP.test(line)) {
        findings.push(`${full}:${i + 1}: ${line.trim().slice(0, 120)}`);
      }
    });
  }
}

for (const r of roots) walk(r);

if (findings.length) {
  console.error(`no-card-form: ${findings.length} card-shaped field(s) found. The site must never accept card data.`);
  for (const f of findings) console.error('  ' + f);
  process.exit(1);
}
console.log('no-card-form: no card fields anywhere in src/ or public/');
