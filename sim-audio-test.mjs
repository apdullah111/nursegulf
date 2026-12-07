import { pitchForSpo2, PITCH_LOW_HZ, PITCH_HIGH_HZ, ALARM_SHAPE } from '/tmp/audio.mjs';
/* The pitch mapping, at unit level: logarithmic, every 1% moves it, monotonic,
   anchored where the sources anchor it, and clamped outside its range. */
const out = {};
out.anchors = Math.round(pitchForSpo2(70)) === PITCH_LOW_HZ && Math.round(pitchForSpo2(100)) === PITCH_HIGH_HZ;
out.monotonic = [70, 75, 80, 85, 90, 95, 100].every((s, i, a) => i === 0 || pitchForSpo2(s) > pitchForSpo2(a[i - 1]));
const step = pitchForSpo2(91) - pitchForSpo2(90);
out.every1Percent = step > 4 && [85, 90, 95].every((s) => Math.abs((pitchForSpo2(s + 1) / pitchForSpo2(s)) - (pitchForSpo2(s) / pitchForSpo2(s - 1))) < 1e-9);
out.ratioSteps = Math.abs((pitchForSpo2(96) / pitchForSpo2(95)) - (pitchForSpo2(86) / pitchForSpo2(85))) < 1e-9;
out.clamped = Math.abs(pitchForSpo2(40) - PITCH_LOW_HZ) < 0.001 && Math.abs(pitchForSpo2(120) - PITCH_HIGH_HZ) < 0.001;
out.prioritiesDiffer = ALARM_SHAPE.high.pulses === 3 && ALARM_SHAPE.advisory.pulses === 1 && ALARM_SHAPE.high.cycleMs < ALARM_SHAPE.advisory.cycleMs;
console.log(JSON.stringify({ ...out, sample: { 90: Math.round(pitchForSpo2(90)), 95: Math.round(pitchForSpo2(95)), 99: Math.round(pitchForSpo2(99)) } }));
console.log('all pass:', Object.values(out).every(Boolean));
