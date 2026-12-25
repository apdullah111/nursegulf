/*
  Sound.

  Two jobs, in the order they matter to a nurse:

  1. The pulse tone tracks saturation continuously. A falling pitch is heard
     before a falling number is read. The mapping is logarithmic - equal pitch
     steps for equal saturation steps, which is how the ear works - and it
     changes at every 1%, because a tone that only steps at thresholds hides
     the drift between them. 70% is 390 Hz and 100% is 930 Hz.

     Sources: Brown, Sanderson et al., "A comparison of linear and logarithmic
     auditory tones in pulse oximeters" (Plymouth, psy-research): logarithmic
     semitone scale, 390 Hz at 70% and 930 Hz at 100%. Loeb, Brecknell and
     Sanderson, "The Sounds of Desaturation: A Survey of Commercial Pulse
     Oximeter Sonifications", Anesth Analg 2016;122:1395-403: fundamental
     frequency at 100% ranged 479-921 Hz across 21 commercial oximeters, step
     sizes were linear in 6 models and logarithmic in 6, and only 6 models
     changed pitch at every 1% step. Ours is logarithmic and steps every 1%.

  2. Alarms have two priorities that sound different. High priority is a burst
     of three pulses repeated; advisory is a single pulse at a longer interval.
     This is our own design, described in our own terms. No standard is cited
     for it, because none was read.
*/

export const PITCH_LOW_HZ = 390; // at 70%
export const PITCH_HIGH_HZ = 930; // at 100%
const PITCH_AT_70 = 70;
const PITCH_AT_100 = 100;

/** fundamental frequency of the pulse tone for a saturation, in Hz */
export function pitchForSpo2(spo2: number): number {
  const s = Math.max(PITCH_AT_70, Math.min(PITCH_AT_100, spo2));
  const ratio = Math.pow(PITCH_HIGH_HZ / PITCH_LOW_HZ, 1 / (PITCH_AT_100 - PITCH_AT_70));
  return PITCH_LOW_HZ * Math.pow(ratio, s - PITCH_AT_70);
}

export type Priority = 'high' | 'advisory';

/** the shape of one alarm cycle: how many pulses, how fast, how long between cycles */
export const ALARM_SHAPE: Record<Priority, { pulses: number; pulseMs: number; gapMs: number; cycleMs: number }> = {
  high: { pulses: 3, pulseMs: 120, gapMs: 90, cycleMs: 2500 },
  advisory: { pulses: 1, pulseMs: 150, gapMs: 0, cycleMs: 6000 },
};

export type AudioState = {
  spo2: number;
  hr: number;
  rr: number;
  alarms: { tone: Priority }[];
  silenced: boolean;
  enabled: boolean;
  /* the devices, so the bay sounds like a bay rather than like a metronome */
  pump: { running: boolean; rate: number };
  vent: { on: boolean };
};

/** a pump ticks as it delivers; the interval shortens as the rate rises. Model behaviour. */
export const pumpIntervalMs = (rate: number) => Math.max(140, Math.min(1200, 24000 / Math.max(1, rate)));
/** a ventilator sounds once per breath, at the rate it is set to */
export const breathIntervalMs = (rr: number) => 60000 / Math.max(4, Math.min(40, rr));

type Ctx = AudioContext | null;

/**
 * A small sound engine. It owns nothing about the patient: it is told the
 * saturation, the rate and which alarms are standing, and it makes the sounds.
 */
export class SimAudio {
  private ctx: Ctx = null;
  private master: GainNode | null = null;
  private lastBeat = 0;
  private lastCycle = 0;
  private state: AudioState = {
    spo2: 100, hr: 70, rr: 14, alarms: [], silenced: false, enabled: false,
    pump: { running: false, rate: 0 }, vent: { on: false },
  };
  private lastPump = 0;
  private lastBreath = 0;

  get enabled() {
    return this.state.enabled;
  }

  /** sound needs a gesture; call this from the first real click */
  async enable() {
    if (typeof window === 'undefined') return false;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.state.enabled = true;
    if (this.master) this.master.gain.value = 0.22;
    try { sessionStorage.setItem('sim-sound', 'on'); } catch {}
    return true;
  }

  disable() {
    this.state.enabled = false;
    if (this.ctx && this.master) this.master.gain.value = 0;
    try { sessionStorage.setItem('sim-sound', 'off'); } catch {}
  }

  /** what the learner chose last time, for the session: a simulator that cannot be silenced
      is one nobody opens on a train, and one that forgets is one they silence every time */
  static remembered(): boolean {
    try { return sessionStorage.getItem('sim-sound') === 'on'; } catch { return false; }
  }

  update(s: Partial<AudioState>) {
    this.state = { ...this.state, ...s };
  }

  /** one breath: a short filtered-noise swell, not a tone, because air is not a note */
  private breath() {
    if (!this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime;
    const dur = 0.5;
    const buf = this.ctx.createBuffer(1, Math.ceil(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(0.05, t0 + 0.12);
    env.gain.linearRampToValueAtTime(0, t0 + dur);
    src.connect(lp); lp.connect(env); env.connect(this.master);
    src.start(t0); src.stop(t0 + dur);
  }

  private pulse(atMs: number, freq: number, ms: number, gain: number) {
    if (!this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + atMs / 1000;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.01);
    env.gain.setValueAtTime(gain, t0 + ms / 1000 - 0.01);
    env.gain.linearRampToValueAtTime(0, t0 + ms / 1000);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + ms / 1000 + 0.02);
  }

  /**
   * Called on every animation frame with the patient's current numbers. The
   * pulse tone lands once per beat at the saturation's pitch; a standing alarm
   * adds its cycle on top, unless it is silenced.
   */
  tick(nowMs: number) {
    if (!this.state.enabled || !this.ctx) return;
    /* the devices first: they are quieter and they sit under the monitor */
    if (this.state.pump.running && this.state.pump.rate > 0) {
      const p = pumpIntervalMs(this.state.pump.rate);
      if (nowMs - this.lastPump >= p) { this.lastPump = nowMs; this.pulse(0, 180, 22, 0.05); }
    }
    if (this.state.vent.on) {
      const b = breathIntervalMs(this.state.rr);
      if (nowMs - this.lastBreath >= b) { this.lastBreath = nowMs; this.breath(); }
    }
    /* the interval is 60000/HR in real milliseconds and it is deliberately NOT scaled by the
       speed control: at 4x the number on the monitor moves four times faster but still beats at
       its own rate, because a beep at four times the displayed rate is a buzz, not a faster
       patient. The clock stretch is a viewing convenience; the sound stays the patient's
       real-time voice, and the beep sounds like the number beside it at any speed. */
    const beatMs = 60000 / Math.max(30, Math.min(200, this.state.hr));
    if (nowMs - this.lastBeat >= beatMs) {
      this.lastBeat = nowMs;
      // the tone is a little louder at lower saturation: a quiet desaturation is
      // the one that gets missed (Loeb et al., 2016)
      const drop = Math.max(0, 100 - this.state.spo2);
      const gain = 0.25 + Math.min(0.5, drop / 60);
      this.pulse(0, pitchForSpo2(this.state.spo2), 150, gain);
    }
    if (this.state.silenced || this.state.alarms.length === 0) return;
    const p: Priority = this.state.alarms.some((a) => a.tone === 'high') ? 'high' : 'advisory';
    const shape = ALARM_SHAPE[p];
    if (nowMs - this.lastCycle >= shape.cycleMs) {
      this.lastCycle = nowMs;
      for (let i = 0; i < shape.pulses; i++) {
        const at = i * (shape.pulseMs + shape.gapMs);
        this.pulse(at, p === 'high' ? 988 : 660, shape.pulseMs, p === 'high' ? 0.55 : 0.32);
      }
    }
  }
}
