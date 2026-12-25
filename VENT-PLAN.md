# Ventilator: state at 5438ddf

Working note on sim/icu-room. Untracked. Delete when the ventilator is finished.

## Built (5438ddf)
- Engine: `vent {on, mode, fio2, peep, vt, rate}`, `setVent()` with a log line per change,
  `pbwKg` (ARDSNet predicted body weight, height now in the scenario), `vtPerKg`.
- Volume control takes rate and volume from the patient's drive; pressure support leaves both.
- FiO2 -> alveolar gas -> shunt equation -> Severinghaus -> oximeter lag (20 s time constant).
- PEEP -> shunt on a saturating curve measured from the 5 cmH2O floor.
- Peak and plateau from a compliance that falls with shunt; peak carries the resistive term.
- Peak-pressure alarm with the reason attached (plateau >= 30: lung or chest wall; below: airway).
- Visible alarm strip under the header (there was none before; alarms were sound + a 4-line log).
- Panel: mode, FiO2, PEEP, tidal volume in mL and mL/kg PBW, rate. Off shows no controls.

## Tests, all passing
- sim-vent-test: paired vs control. SpO2 91.1 -> 97.2 on FiO2 0.6 / PEEP 10; control 91.
  Lag: 93.6 at 10 s, 96.0 at 30 s, 97.3 at 60 s. PaCO2 34.5 -> 56 (permissive hypercapnia).
- sim-vent-ps-test: pressure support ignores the set rate (patient 22-23 vs set 16), the rate
  falls from 31 to 22 as the hypoxic drive is corrected (control stays 31), SpO2 97.7 vs 91.4,
  peak reported. This is the evidence that the mode button is not presentation-only.

## Decisions from main (8:21)
- The PEEP-to-shunt curve STAYS as a labelled model behaviour, no citation implied. Removing
  it would teach something false; citing it would be inventing a source.
- Do NOT add the low-pressure alarm on its own. Build the cause first - a circuit the learner
  can disconnect, or a patient who coughs the tube out - and let the alarm fall out of it.
- Pressure support stays visible only because it now has a paired run (sim-vent-ps-test).
- Permissive hypercapnia is named in the debrief (38178cd).

## Not built, in the order I would do them
1. PEEP -> venous return -> stroke volume. A real effect and a good teaching point (high PEEP
   can drop the pressure), and it needs a sourced magnitude, not a guess.
2. DONE at 7a91110: the circuit can be disconnected at the patient end (a control on the
   panel), which drops peak and plateau to 0, stops gas exchange, and lets the low-pressure
   alarm fall out of the cause. Measured: SpO2 97.3 -> 93.8 at 30 s -> 88.5 at 90 s, PaCO2
   57 -> 60 -> 66, recovers to 97.2 on reconnect. Still missing: a tube that comes out (the
   same alarm, a different cause) and a blocked tube for the high-pressure airway branch.
3. Suction and a mucous plug: the airway branch of the high-pressure alarm currently has no
   in-sim cause either - the learner can only reach it by setting a volume the lung cannot take.

## Sourcing notes
- ARDSNet protocol: https://www.ardsnet.org/files/ventilator_protocol_2008-07.pdf
  (Vt 8 -> 6 mL/kg PBW, plateau <= 30, oxygenation goal PaO2 55-80 / SpO2 88-95, min PEEP 5,
  both FiO2/PEEP tables).
- UCSF Hospital Handbook, Troubleshooting the Ventilator:
  https://hospitalhandbook.ucsf.edu/05-troubleshooting-ventilator/05-troubleshooting-ventilator
  (high peak + high plateau = lung/chest wall; high peak + normal plateau = airway; low + low
  = disconnection).
- MacLeod 2005, Anaesthesia: desaturation response time 130 s (normothermia) to 215 s (mild
  hypothermia) for a finger probe.
- Nihon Kohden SpO2 performance digest: averaging 4/8/16 s per ISO 80601-2-61; data update
  period must alarm if it exceeds 30 s.
- UNSOURCED, stated as model behaviour and not as a cited number: the PEEP-to-shunt
  recruitment curve. No published relationship I would cite for this patient.
