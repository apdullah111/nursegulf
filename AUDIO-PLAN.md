# Monitor sound: what it is and how it is proved

Asked for by the user at 10:53 ("the sounds are real and they react to the drugs and the pressure
and everything"), routed through main. Not started. Ordered after the drawer fixes, as its own
commit, with a mute.

## The rule that governs it

The sound reads the same store the monitor renders from. There is no interval of its own, no
timer, no sampling loop with its own clock. If the beep and the number can disagree they will,
and a learner will hear 120 while the monitor reads 138.

## Shape

- `src/sim/audio.ts` already exists (pulse tone following the saturation, two alarm priorities,
  started by the user's own tap in the header). It is the only place a Web Audio node is created.
- The beep interval is derived from `v.hr` at the moment the oscillator is scheduled, and the
  next beep is scheduled from the store's next update, not from a `setInterval`.
- Tone falls as `v.spo2` falls: a short exponential pitch map, model behaviour, no citation
  implied, stated as such in the code.
- Alarms come from `s.alarms` (the same array the monitor names), one priority per alarm, and
  they stop when the alarm clears, which is what makes treating the cause audible.
- Pump: a short mechanical tick while `running` and the rate is above zero, its rate from the
  pump's own rate. Ventilator: its own sound while `on`.
- Mute: persists for the session (sessionStorage), and the existing "Sound off" control in the
  header is the toggle. No second mute.

## How the divergence is proved

1. `grep -n "setInterval\|setTimeout" src/sim/audio.ts` must return nothing that schedules a
   beep; the only timers allowed are inside the scheduler for the next oscillator, and its
   interval is computed from the store's heart rate at that instant.
2. A harness test that steps the engine with a fixed dt and records, for each beep the audio
   layer schedules, the `hr` it used and the `hr` the monitor's own renderer read in the same
   tick; the two arrays must be identical, not merely close.
3. A second run at 4x: the beep interval must scale with the sim clock, not the wall clock, so a
   4x run beeps four times as often in wall time and the same number of times per sim minute.
4. A run where a drug changes the heart rate: press Start on noradrenaline, and the beep rate
   must change with no code path other than the store changing.
