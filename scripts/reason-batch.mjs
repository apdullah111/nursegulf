#!/usr/bin/env node
/* The batch harness for a wrong-option-reason read.
 *
 * Two jobs, both mechanical, so a batch is judgement rather than plumbing:
 *
 *   emit-sql   turn a batch file into the one statement that returns each flagged reason from
 *              the database (ng_key, payload.w[index]). Reasons and keys are database-served;
 *              the option text is bundle-served. The review needs both, and they come from
 *              different places, which is the whole reason this file exists.
 *   render     put them side by side: the option text the reader actually sees, taken from the
 *              served bundle, beside the reason the reader actually gets. A judgement is then
 *              made against the served option, never against the source tree.
 *
 * The refusal path matters as much as the comparison. An id that is not in the served bundle, or
 * an index past the end of its options, is listed as NOT REVIEWABLE rather than compared against
 * whatever option happens to sit at that index. An earlier version of this extractor matched only
 * the plain item shape and reported gulf-0552 as absent from the bundle when it is a case_study
 * sub-item under gulf-case-003: a missing id and a differently shaped item look identical to a
 * narrow regex, so the extractor reads every options array and takes the id that follows it,
 * which covers plain items and case items alike.
 *
 * Batch file: one flag per line, "id index" (0-based, the position of the wrong option).
 * Lines starting with # are ignored.
 *
 *   node scripts/reason-batch.mjs emit-sql flags.txt
 *   node scripts/reason-batch.mjs render flags.txt reasons.json
 *
 * reasons.json maps "<id>|<index>" to the reason string exactly as the read-back returned it.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const SITE = 'https://apdullah111.github.io/nursegulf';
const CACHE = path.join(os.tmpdir(), 'reason-batch-cache');

function readFlags(file) {
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const [id, idx] = t.split(/\s+/);
    if (!id || !/^\d+$/.test(idx || '')) throw new Error(`bad flag line: ${line}`);
    out.push([id, Number(idx)]);
  }
  if (!out.length) throw new Error(`no flags in ${file}`);
  return out;
}

function emitSql(flags) {
  const vals = flags.map(([i, n]) => `('${i}',${n})`).join(',');
  console.log(`-- read-back for ${flags.length} flag(s); run as the reader, then paste the rows into reasons.json`);
  console.log('set local role authenticated;');
  console.log("select v.id as id, v.idx::text as idx, coalesce(ng_key(v.id)->'w'->>(v.idx::text),'(none)') as reason");
  console.log(`from (values ${vals}) as v(id,idx) order by v.id, v.idx;`);
}

async function cached(url, name) {
  const file = path.join(CACHE, name);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  const body = await res.text();
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(file, body);
  return body;
}

/** id -> options, read from the served bundle, which is what a reader is shown. */
async function servedOptions() {
  const html = await cached(`${SITE}/?t=${Date.now()}`, 'index.html');
  const entry = (html.match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [])[0];
  if (!entry) throw new Error('cannot find the entry bundle in the served page');
  const ent = await cached(`${SITE}/${entry}`, entry.replace(/\//g, '_'));
  const chunks = [...new Set(ent.match(/(?:exam|review)-group-\d+-[A-Za-z0-9_-]+\.js/g) || [])];
  const opts = new Map();
  for (const name of chunks) {
    const body = await cached(`${SITE}/assets/${name}`, name);
    let at = body.indexOf('options:[');
    while (at >= 0) {
      let i = at + 'options:['.length, depth = 1, inStr = false, esc = false;
      while (i < body.length && depth > 0) {
        const ch = body[i];
        if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; }
        else if (ch === '"') inStr = true;
        else if (ch === '[') depth += 1;
        else if (ch === ']') depth -= 1;
        i += 1;
      }
      const arr = body.slice(at + 'options:['.length, i - 1);
      const tail = body.slice(i, i + 400);
      /* not a bare /id:"…"/: case_id:"…" contains id:"…" as a substring, and matching it
         filed the whole case under its case id, which is how gulf-0552 first looked absent. */
      const m = tail.match(/(?<![A-Za-z_])id:"([^"]+)"/);
      if (m && !opts.has(m[1])) {
        try { opts.set(m[1], JSON.parse('[' + arr + ']')); } catch { /* unparseable, skip */ }
      }
      at = body.indexOf('options:[', i);
    }
  }
  return opts;
}

async function render(flags, reasons) {
  const opts = await servedOptions();
  const missing = [];
  for (const [id, idx] of flags) {
    const served = opts.get(id);
    const reason = reasons[`${id}|${idx}`];
    console.log('='.repeat(78));
    console.log(`${id}  option ${idx}`);
    if (!served) {
      missing.push(`${id} (not in the served bundle)`);
      console.log('  SERVED OPTION: item not found in the served bundle');
    } else if (idx >= served.length) {
      missing.push(`${id} (index ${idx} beyond ${served.length} options)`);
      console.log(`  SERVED OPTION: index out of range, the item has ${served.length} options`);
    } else {
      console.log(`  SERVED OPTION: ${served[idx]}`);
    }
    console.log(reason === undefined ? '  SERVED REASON: no reason returned for this index' : `  SERVED REASON: ${reason}`);
  }
  if (missing.length) {
    console.log('');
    console.log('NOT REVIEWABLE THIS BATCH: ' + missing.join('; '));
  }
}

const [, , cmd, flagFile, reasonsFile] = process.argv;
if (!cmd || !flagFile) {
  console.error('usage: reason-batch.mjs emit-sql <flags.txt> | render <flags.txt> <reasons.json>');
  process.exit(2);
}
const flags = readFlags(flagFile);
if (cmd === 'emit-sql') {
  emitSql(flags);
} else if (cmd === 'render') {
  const reasons = reasonsFile && fs.existsSync(reasonsFile) ? JSON.parse(fs.readFileSync(reasonsFile, 'utf8')) : {};
  await render(flags, reasons);
} else {
  console.error(`unknown command ${cmd}`);
  process.exit(2);
}
