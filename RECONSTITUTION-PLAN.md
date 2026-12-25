# Reconstitution, drip rate, blood, ABG: what the model has to hold

Working note. Not shipped. Written 2026-12-08 after the order: two channels (done), then
reconstitution and mixing, then the drip rate, then drawing blood, then the ABG.

## The quantity that does not exist yet

Today a pump holds a **rate in the drug's own unit** (`mcg/min`, `mcg/kg/min`) and the PD
curve reads that number. That is why 200 mg in 100 mL and 200 mg in 500 mL cannot be told
apart: neither exists as a fact anywhere in the model.

The change, in one sentence: a bag holds a **volume** and a **mass of drug**, the
**concentration** is derived from those two, the pump sets a **rate in mL/h**, and the dose
the PD curves read is `rate × concentration` (per kg where the drug is dosed per kg).

Everything downstream then reads one number rather than four copies of it:

- the PD curve (`effect()`), which today reads `p.rate` directly;
- the panel's rate line, which should show both what is set (mL/h) and what it delivers
  (mcg/kg/min), because a nurse checks one against the other;
- the log lines, which must say the dose and the concentration, not only the rate;
- the source line, which already reads the drug record and must keep doing so.

## The steps a nurse actually takes

1. Choose a diluent and a volume (sodium chloride 0.9 %, glucose 5 %, the bag sizes stocked).
2. Reconstitute a powder: a vial, a diluent volume, a resulting concentration, and the fact
   that some drugs need shaking and some must not be shaken.
3. Draw the dose with a syringe: a volume, out of a vial whose concentration is now known.
4. Inject it into the bag: mass into volume, and the bag's concentration changes.
5. Hang it and set a rate; or run it as a bolus from the syringe.

Each step is a device with its own state, and each one has a number that can be checked
against the label. Nothing here should be a card that changes a value with no arithmetic.

## The drip rate falls out

A gravity set with a roller clamp is drops per minute against a drop factor (20 drops/mL is
the common giving set). Once concentration exists, drops/min → mL/h → dose is arithmetic,
and the panel can show all three. It is a second way to give the same infusion, not a
second model.

## Drawing blood

A site, a needle, a syringe, a volume removed. The patient's own numbers change because the
volume left: haemoglobin and platelets fall by dilution only if fluid went in, and the
haemodynamic effect of 10 mL is nil, which is honest and should be said rather than
invented. The sample is an object that can be sent to the analyser, which is where the ABG
comes from.

## The ABG, and the commitment

It must come out of the gas-exchange model, not a table. The engine already computes
alveolar oxygen from FiO2 and PEEP, CO2 from production and alveolar ventilation, and a
shunt fraction that raises the gradient. What is missing for a full gas is haemoglobin
carrying capacity and the acid-base side (bicarbonate, base excess).

Test before claiming: invented states (not the designed ones), each with an expected range
from a source, and the report says which states were tried and where the model is not good
enough. If it cannot hold up, the answer is that we wait, not a table with the model's name
on it.

## Order

1. concentration in the model, with the existing two drugs migrated and every panel and
   curve reading it (no behaviour change intended; the tests should prove that)
2. the diluent and reconstitution step, with a vial and a syringe
3. adding to a bag, and the bag's concentration changing
4. the drip set and drops per minute
5. drawing blood as an object and a volume
6. the analyser and the ABG, if and only if the gas model earns it

Nothing here touches the arrest path.
