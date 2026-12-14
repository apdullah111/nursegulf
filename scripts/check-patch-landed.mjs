#!/usr/bin/env node
// Confirms that a patch cut against a clone has actually reached the served site.
// Usage: node scripts/check-patch-landed.mjs --expect-index FILE [--wait S] [--url URL]
//   --expect-index  the public/bank/index.json from the patched clone (required)
//   --wait          seconds to keep polling before giving up (default 0)
//   --url           served bank index URL (default the GitHub Pages manifest)
// Exit: 0 landed and matching, 1 not landed (or still different when --wait ran out), 2 usage.
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (name, dflt = null) => {
  const i = args.indexOf(name);
  return i === -1 ? dflt : args[i + 1];
};
const expectPath = opt('--expect-index');
const wait = Number(opt('--wait', '0'));
const url = opt('--url', 'https://apdullah111.github.io/nursegulf/bank/index.json');
if (!expectPath) {
  console.error('usage: check-patch-landed.mjs --expect-index FILE [--wait S] [--url URL]');
  process.exit(2);
}

const expected = JSON.parse(readFileSync(expectPath, 'utf8'));
const flat = (o, p = '', out = {}) => {
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    for (const k of Object.keys(o)) flat(o[k], p ? `${p}.${k}` : k, out);
  } else out[p] = o;
  return out;
};
const want = flat(expected);

const compare = async () => {
  const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) return { ok: false, why: `manifest fetch ${res.status}` };
  const got = flat(await res.json());
  const diffs = [];
  for (const k of Object.keys(want)) {
    if (k === 'generated_at' || k.startsWith('built')) continue;
    if (String(got[k]) !== String(want[k])) diffs.push(`${k}: served ${got[k]} vs expected ${want[k]}`);
  }
  if (diffs.length) return { ok: false, why: diffs.slice(0, 12).join('; '), n: diffs.length };
  return { ok: true, items: got['summary.items'], adult: got['counts.gulf.adult'] };
};

const deadline = Date.now() + wait * 1000;
for (;;) {
  let r;
  try {
    r = await compare();
  } catch (e) {
    r = { ok: false, why: `fetch failed: ${e.message}` };
  }
  if (r.ok) {
    console.log(`landed: served manifest matches ${expectPath} (summary.items ${r.items}, counts.gulf.adult ${r.adult})`);
    process.exit(0);
  }
  if (Date.now() >= deadline) {
    console.log(`not landed: ${r.why}`);
    process.exit(1);
  }
  await new Promise((s) => setTimeout(s, 15000));
}
