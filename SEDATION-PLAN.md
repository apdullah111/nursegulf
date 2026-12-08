# Sedation first: what the shelf needs and where the numbers come from

Working note. Not shipped. Written 2026-12-08, after the order: stock what the scenarios
need, starting with sedation and analgesia, then a reversal agent, then a relaxant.

## The rule this work has to obey

An empty bay that says empty is honest. A bay holding a plausible-looking vial whose effect
is invented is the thing the project has avoided from the start. So each drug goes in with:
label-accurate packaging, INN name, mg/mL, and a PD curve read from a source and quoted in
the commit. Where the source gives a range rather than a point, the panel says "range" and
does not present a middle value as fact.

## The engine dimension that is missing

`Physio` has no sedation state. Before any sedative can be honest, the model needs:

- `sedation: 0..1` - depth, driven by effect-site concentration, not by the pump setting.
- respiratory drive: `drive` already exists (acid, CO2, hypoxic terms). Sedation has to
  multiply it down, and at deep sedation the patient must stop triggering the ventilator,
  which is the whole reason a sedated patient is ventilated.
- `map`/`svr`: propofol lowers both. The label calls the hypotension profound and says
  patients with low vascular tone (sepsis) are more susceptible, which is exactly the
  patient in the septic scenario.

Without those three the drug would be a card that changes nothing.

## Propofol - read from the label, not recalled

DailyMed, propofol injectable emulsion (setid 9ba70032-40c2-41c5-9f99-d1f94032d3dc),
section 2.6 "Intensive Care Unit (ICU) Sedation of Intubated, Mechanically Ventilated Adult
Patients":

- initiation "should begin at 5 mcg/kg/min (0.3 mg/kg/hour)", increased "by increments of
  5 mcg/kg/min to 10 mcg/kg/min (0.3 mg/kg/hour to 0.6 mg/kg/hour) until the desired level
  of sedation is achieved", with "a minimum period of 5 minutes between adjustments"
- maintenance "5 mcg/kg/min to 50 mcg/kg/min (0.3 mg/kg/hour to 3 mg/kg/hour)"; "rates of
  50 mcg/kg/min or higher may be required", and "these higher rates of administration may
  increase the likelihood of patients developing hypotension"
- ceiling: "Administration should not exceed 4 mg/kg/hour unless the benefits outweigh the
  risks"
- section 5.8: monitor for "early signs of significant hypotension and/or cardiovascular
  depression, which may be profound. These effects are responsive to discontinuation ...
  intravenous fluid administration, and/or vasopressor therapy"
- section 2.6 also: "Patients with compromised myocardial function, intravascular volume
  depletion, or abnormally low vascular tone (e.g., sepsis) may be more susceptible to
  hypotension"

So the pump range the panel offers is 5 to 50 mcg/kg/min with the 4 mg/kg/h ceiling shown,
the onset is minutes not seconds (5 min between adjustments is the label's own number), and
the hypotension is a real, reversible effect rather than a warning text.

## Still to read before those drugs go in

- an opioid for analgesia: morphine or fentanyl, ICU bolus and infusion doses, and its own
  respiratory depression - the label, same way
- a reversal agent: naloxone, dose and duration relative to the opioid it reverses
- a relaxant: only if a scenario needs one; the label's onset and duration, and the fact
  that a paralysed patient cannot show pain

## Order of work

1. `sedation` state + drive multiplier + propofol, engine test with numbers
2. the shelf bay for propofol, packaging, and a frame at 1280 and 360
3. an opioid and its own PD
4. naloxone against it
5. relaxant last, and only with a scenario that needs it

Nothing here touches the arrest path, which stays exactly as it is at dbef419 + the second
amiodarone dose.
