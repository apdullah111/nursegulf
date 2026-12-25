#!/usr/bin/env node
/*
 * The numbers in the simulator's timeline are the engine's numbers, not ours.
 *
 * An event that reports a pressure is a claim about what the model produces at that second. If the
 * model moves, the sentence keeps saying the old number and the page starts lying to a student in a
 * way nobody notices, because a plausible sentence about a monitor reads as fact.
 *
 * So every timeline event whose text states a MAP is measured here: the engine is stepped at 1x from
 * the scenario's own opening state, the MAP at the event's second is read, and the stated value has
 * to be that number within one mmHg. A trend word ("falling" or "rising") has to match the direction
 * the model actually moved over the ten seconds before the event.
 *
 * Run by the build, after the scenario is compiled: node scripts/check-sim-events.mjs
 */
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = mkdtempSync(join(tmpdir(), 'ng-sim-events-'));
const entry = join(dir, 'entry.ts');
const out = join(dir, 'entry.cjs');

writeFileSync(entry, `
import { Sim } from ${JSON.stringify(join(process.cwd(), 'src/sim/engine.ts'))};
import * as S from ${JSON.stringify(join(process.cwd(), 'src/sim/scenario.ts'))};
import { septicDecline } from ${JSON.stringify(join(process.cwd(), 'src/sim/deterioration.ts'))};

const scenarios = Object.values(S).filter((v) => v && typeof v === 'object' && Array.isArray(v.timeline));
const result = [];
for (const sc of scenarios) {
  const sim = new Sim(sc);
  const decline = sc.decline === 'sepsis' ? septicDecline(sc.weightKg) : null;
  const dt = 1 / 60;
  const readings = [];
  const horizon = Math.max(...sc.timeline.map((e) => e.at)) + 1;
  let next = 0;
  while (sim.t < horizon) {
    sim.step(dt);
    if (decline) decline.step(sim);
    if (sim.t >= next) { readings.push([next, sim.v.map]); next += 1; }
  }
  result.push({
    id: sc.id,
    events: sc.timeline.map((e) => ({ id: e.id, at: e.at, text: e.text })),
    map: readings,
  });
}
console.log(JSON.stringify(result));
`);

await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' });
const raw = execFileSync(process.execPath, [out], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
rmSync(dir, { recursive: true, force: true });

const scenarios = JSON.parse(raw);
const problems = [];
let checked = 0;

for (const sc of scenarios) {
  for (const ev of sc.events) {
    const stated = /MAP\s+(\d{1,3})/i.exec(ev.text || '');
    if (!stated) continue;
    checked += 1;
    const want = Number(stated[1]);
    const at = sc.map.find(([t]) => t === Math.round(ev.at));
    if (!at) { problems.push(`${sc.id} ${ev.id}: no reading at ${ev.at}s`); continue; }
    const got = at[1];
    if (Math.abs(got - want) > 1) {
      problems.push(`${sc.id} ${ev.id}: the text says MAP ${want} at ${ev.at}s, the engine is at ${got.toFixed(1)}`);
    }
    const back = sc.map.find(([t]) => t === Math.max(0, Math.round(ev.at) - 10));
    const word = /falling|drifting down|dropping/i.test(ev.text) ? 'fall' : /rising|climbing/i.test(ev.text) ? 'rise' : null;
    if (word && back) {
      const slope = got - back[1];
      if (word === 'fall' && slope > -0.2) problems.push(`${sc.id} ${ev.id}: the text says falling, the engine moved ${slope.toFixed(2)} over the ten seconds before it`);
      if (word === 'rise' && slope < 0.2) problems.push(`${sc.id} ${ev.id}: the text says rising, the engine moved ${slope.toFixed(2)} over the ten seconds before it`);
    }
  }
}

if (!checked) {
  console.error('sim-events: FAILED - no timeline event states a pressure, so this check measured nothing');
  process.exit(1);
}
if (problems.length) {
  console.error(`sim-events: FAILED - ${problems.length} timeline line(s) disagree with the engine:`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`sim-events: ${checked} timeline pressure reading(s) match the engine at their own second`);
