import React, { useEffect, useRef } from 'react';

/* A bedside monitor: three sweeps and a numeric block. The traces are generated
   from the vitals the engine computed, not from a loop of canned animation, so a
   rate of 134 really is 134 beats a minute and the pleth amplitude really does
   follow perfusion. */

const ECG = (ph: number) => {
  // lead II: P, then QRS with a real Q and S, then T. Narrow enough to read as a spike.
  const g = (c: number, w: number, a: number) => a * Math.exp(-((ph - c) * (ph - c)) / (2 * w * w));
  return g(0.13, 0.016, 0.11) - g(0.245, 0.008, 0.10) + g(0.262, 0.007, 1.0) - g(0.285, 0.010, 0.22) + g(0.55, 0.042, 0.20);
};

const PLETH = (ph: number) => {
  if (ph < 0.12) return Math.sin((ph / 0.12) * Math.PI * 0.5) * 0.85;
  if (ph < 0.3) return 0.85 - (ph - 0.12) * 1.1;
  if (ph < 0.38) return 0.66 + Math.sin(((ph - 0.3) / 0.08) * Math.PI) * 0.14;
  return Math.max(0, 0.66 - (ph - 0.38) * 1.55);
};

export function Monitor({ register, alarmRef }: { register: (fn: (v: any, dt: number) => void) => () => void; alarmRef: React.RefObject<HTMLDivElement> }) {
  const cv = useRef<HTMLCanvasElement | null>(null);
  const num = useRef<Record<string, HTMLSpanElement | null>>({});

  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    let w = 0, h = 0;
    const fit = () => {
      const r = c.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(1, Math.round(r.width));
      h = Math.max(1, Math.round(r.height));
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(c);

    const lanes = [
      { key: 'ecg', colour: '#6ee7b7', top: 0.04, height: 0.3, amp: 0.44 },
      { key: 'pleth', colour: '#8ff2e2', top: 0.38, height: 0.28, amp: 0.38 },
      { key: 'resp', colour: '#f7d3a3', top: 0.7, height: 0.24, amp: 0.3 },
    ];
    const buf: Record<string, number[]> = { ecg: [], pleth: [], resp: [] };
    let phase = 0, respPhase = 0, acc = 0;
    let vfT = 0;
    const rate = 120;
    /* Coarse fibrillation, not a flat line: a wandering baseline with fine irregular
       spikes. A monitor that flat-lines a fibrillating heart teaches the wrong rhythm. */
    const VF = () => {
      vfT += 1 / rate;
      return 0.5 * Math.sin(vfT * 37.7) * Math.sin(vfT * 11.3 + 1.7)
        + 0.32 * Math.sin(vfT * 53.1 + 0.6)
        + 0.18 * Math.sin(vfT * 97.3);
    };

    const draw = (v: any, dt: number) => {
      const hr = v.hr || 80, rr = v.rr || 14, perf = v.perfusion || 1;
      const inVf = v.rhythm === 'vf';
      const perBeat = 1 / Math.max(0.3, hr / 60);
      acc += dt;
      const n = Math.min(40, Math.floor(acc * rate));
      if (n > 0) {
        acc -= n / rate;
        const step = 1 / (rate * perBeat);
        for (let i = 0; i < n; i++) {
          buf.ecg.push(inVf ? VF() : ECG(phase));
          buf.pleth.push(PLETH(phase) * Math.min(1.25, 0.45 + perf * 0.7));
          buf.resp.push(Math.sin(respPhase * Math.PI * 2) * Math.min(1.2, 0.4 + rr / 30));
          phase += step;
          if (phase >= 1) phase -= 1;
          respPhase += rr / 60 / rate;
          if (respPhase >= 1) respPhase -= 1;
        }
      }
      const cap = Math.max(240, Math.round(w * 3));
      for (const k of Object.keys(buf)) if (buf[k].length > cap) buf[k].splice(0, buf[k].length - cap);

      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(110,231,183,0.06)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 26) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = 0; y < h; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

      const stepX = w / cap;
      for (const lane of lanes) {
        const a = buf[lane.key];
        const base = (lane.top + lane.height / 2) * h;
        const scale = lane.height * h * lane.amp;
        ctx.beginPath();
        for (let i = 0; i < a.length; i++) {
          const x = i * stepX, y = base - a[i] * scale;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = lane.colour;
        ctx.lineWidth = 1.6;
        ctx.shadowColor = lane.colour;
        ctx.shadowBlur = 7;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      const put = (k: string, s: string) => { const el = num.current[k]; if (el && el.textContent !== s) el.textContent = s; };
      /* In VF there is no rate to report: a number there would be a rate that is not
         happening, and a monitor reading 80 beside a fibrillating trace is a lie. */
      const inVfNow = v.rhythm === 'vf';
      put('hr', inVfNow ? '—' : String(Math.round(hr)));
      put('spo2', String(Math.round(v.spo2)));
      put('map', String(Math.round(v.map)));
      /* the NIBP cell shows the last measurement, not the live pressure: a cuff
         reads when it reads, and the arterial line is the MAP cell. The cell says so,
         because a student who compares 52 with a cuff of 61/41 will do dbp + pp/3,
         get 47.7, and conclude the monitor is wrong. Two numbers from two devices are
         allowed to disagree; a screen that does not say which device is which is what
         makes that read as an error. */
      const nb = v.nibp || { sbp: v.sbp, dbp: v.dbp };
      put('bp', Math.round(nb.sbp) + '/' + Math.round(nb.dbp));
      put('rr', inVfNow ? '—' : String(Math.round(v.rr)));
      put('temp', v.temp.toFixed(1));
      put('lac', v.lactate.toFixed(1));
      if (alarmRef.current) alarmRef.current.dataset.low = v.map < 65 || v.spo2 < 92 ? '1' : '0';
    };

    return register(draw);
  }, [register, alarmRef]);

  return (
    <div className="sim-mon" ref={alarmRef}>
      <div className="sim-mon-bezel">
        <div className="sim-mon-bar">
          <span className="sim-mon-bed">BED 4</span>
          <span className="sim-mon-mode">ICU · ADULT</span>
        </div>
        <div className="sim-mon-screen">
          <canvas ref={cv} />
          <div className="sim-mon-nums">
            <div className="nm hr"><span ref={(e) => { num.current.hr = e; }}>--</span><i>HR</i></div>
            <div className="nm spo2"><span ref={(e) => { num.current.spo2 = e; }}>--</span><i>SpO₂</i></div>
            <div className="nm map"><span ref={(e) => { num.current.map = e; }}>--</span><i>MAP (art)</i></div>
            <div className="nm nibp"><b ref={(e) => { num.current.bp = e; }}>--/--</b><i>NIBP</i></div>
            <div className="nm rr"><span ref={(e) => { num.current.rr = e; }}>--</span><i>RR</i></div>
            <div className="nm temp"><span ref={(e) => { num.current.temp = e; }}>--</span><i>°C</i></div>
            <div className="nm lac"><span ref={(e) => { num.current.lac = e; }}>--</span><i>Lactate</i></div>
          </div>
        </div>
      </div>
    </div>
  );
}
