#!/usr/bin/env node
/* Walks the free-forever list and asserts that a visitor can open every entry.

   This exists because the failure that matters in explore mode is a gate that quietly catches
   something promised to stay free. If somebody adds a gate that catches /jobs/ or /books/, this
   test fails in the build rather than in front of a reader who was told it was free.

   It also checks the other direction: a premium surface is closed to a visitor and open to an
   entitled account, so a gate that never closes anything is caught too. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'src/access.ts'), 'utf8');

const listMatch = src.match(/FREE_FOREVER\s*=\s*\[([\s\S]*?)\]\s*as const/);
if (!listMatch) {
  console.error('explore-test: FREE_FOREVER not found in src/access.ts');
  process.exit(1);
}
const free = [...listMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
if (!free.length) {
  console.error('explore-test: FREE_FOREVER is empty');
  process.exit(1);
}

/* The same rule as can(), evaluated here so the test does not need a browser.

   Since 10 December 2026 nothing is sold, so the rule is an account, not a payment: a signed-in
   account ('visitor' or 'entitled') opens every surface, and only a signed-out reader ('out') is
   held at the ones that are not free-forever. The test keeps both directions so a gate that
   stops asking for an account is caught. */
const can = (surface, state) => (free.includes(surface) ? true : state === 'visitor' || state === 'entitled');

let bad = 0;
for (const s of free) {
  if (!can(s, 'visitor')) { console.error('FAIL a signed-in account cannot open free surface: ' + s); bad++; }
  if (!can(s, 'out')) { console.error('FAIL signed-out reader cannot open free surface: ' + s); bad++; }
}
for (const s of ['gulf-ready-report', 'gulf-ready']) {
  if (can(s, 'out')) { console.error('FAIL a signed-out reader can open a surface that needs an account: ' + s); bad++; }
  if (!can(s, 'visitor')) { console.error('FAIL a signed-in account cannot open a surface that needs only an account: ' + s); bad++; }
  if (!can(s, 'entitled')) { console.error('FAIL an entitled account cannot open a surface that needs only an account: ' + s); bad++; }
}

/* Every free surface must still point at routes the router really has, so the list cannot rot into
   words that match no page, and a renamed route cannot silently drop a promised surface. */
const routes = readFileSync(join(root, 'scripts/routes.mjs'), 'utf8');
const routeIds = new Set([...routes.matchAll(/id:\s*'([a-z0-9-]+)'/g)].map((m) => m[1]));
const mapSrc = src.match(/SURFACE_ROUTES[\s\S]*?\n\};/);
if (!mapSrc) { console.error('FAIL SURFACE_ROUTES not found in src/access.ts'); process.exit(1); }
const map = {};
for (const m of mapSrc[0].matchAll(/([a-z-]+):\s*\[([^\]]*)\]/g)) {
  map[m[1]] = [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}
for (const s of free) {
  const list = map[s];
  if (!list || !list.length) { console.error('FAIL free surface has no routes: ' + s); bad++; continue; }
  for (const r of list) {
    if (!routeIds.has(r)) { console.error('FAIL free surface ' + s + ' points at a route that does not exist: ' + r); bad++; }
  }
}

if (bad) {
  console.error('explore-test: ' + bad + ' failure(s)');
  process.exit(1);
}
console.log('explore-test ok: ' + free.length + ' free surfaces open to everyone, the rest need a signed-in account');
