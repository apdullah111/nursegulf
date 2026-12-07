import { Sim } from '/tmp/engine.mjs';
import { SCENARIOS } from '/tmp/scen.mjs';
import { World, OBJECTS, objectById, accessReady } from '/tmp/objects.mjs';
/* The object layer, at engine level: a place is state, placing does the thing,
   removing undoes it, and an invalid place is refused rather than snapped to. */
const s = new Sim(SCENARIOS[0], 'obj');
const run = (secs) => { for (let i = 0; i < secs * 60; i++) s.step(1 / 60); };
const w = new World(() => s);
run(10);
const out = {};
out.startsInCupboard = w.at('crystalloid') === 'cupboard' && !w.on('crystalloid');
out.refusesUnknown = w.move('ventilator', 'patient') === false;
out.noAccessWithoutCannula = w.move('crystalloid', 'patient') === false && s.infusionMlH === 0;
out.lineNeedsCannula = w.move('line', 'patient') === false;
out.cannulaGoesIn = w.move('cannula', 'patient') === true && accessReady(w);
out.hangs = w.move('crystalloid', 'patient') === true && s.infusionMlH === 15000;
run(60);
const given = s.fluidMl;
out.gaveFluid = given > 200;
out.takeDownStops = w.move('crystalloid', 'room') === true && s.infusionMlH === 0;
run(30);
out.nothingAfterStop = Math.abs(s.fluidMl - given) < 0.01;
w.move('cannula', 'patient'); w.move('crystalloid', 'patient');
out.clearResets = (w.clear(), w.at('crystalloid') === 'cupboard' && s.infusionMlH === 0);
out.everyObjectHasPlaces = OBJECTS.every((o) => o.accepts.length > 0 && !!objectById(o.id));
console.log(JSON.stringify(out));
console.log('all pass:', Object.values(out).every(Boolean));
