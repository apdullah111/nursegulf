import { Sim } from './src/sim/engine';
import { SEPTIC } from './src/sim/scenario';
import { septicDecline } from './src/sim/deterioration';

const s = new Sim(SEPTIC as any);
const d = septicDecline(SEPTIC.weightKg);
const dt = 1 / 60;
const series: string[] = [];
let next = 0;
while (s.t < 60) {
  s.step(dt);
  d.step(s);
  if (s.t >= next) {
    series.push(`${next}s map=${s.v.map.toFixed(2)} hr=${s.v.hr.toFixed(0)} sbp=${s.v.sbp.toFixed(0)} lac=${s.lac?.toFixed?.(2) ?? ''}`);
    next += 5;
  }
}
console.log(series.join('\n'));
console.log('events so far:', (s.log || []).filter((l: any) => l.kind === 'event').map((l: any) => `${l.t.toFixed(1)} ${l.text}`).join(' | ') || 'none');
