# The bay is a world of objects

This note is the architecture the rest of the simulator is built on. It is written down
because the brief for this section arrived in pieces over one night and the order of the
pieces matters more than any single feature.

## The model

Every thing in the bay is an object with state. Nothing is a picture of a thing.

- The nasal cannula is not drawn onto the patient. It is an object that can be absent,
  held in the hand, or placed on the patient.
- The oxygen mask is not part of the bed. It is an object in the room that can be put on
  him and taken off him.
- The fluid bag, the syringes, the drugs, the lines: same model.

Three places an object can be: **in the cupboard**, **in the room**, **on the patient**.
Moving between them is the whole interaction. A drag is a move, not a trigger.

## Placing does something; removing undoes it

An object that is placed changes the physiological state, and taking it away changes it
back. Oxygen on, saturation climbs; oxygen off, it falls. Bag hung, fluid goes in; bag
pulled, it stops.

The state machine in `engine.ts` is the only place that computes what the patient does.
Objects call into it. Objects never compute vitals themselves, and no object may hold a
canned response.

## Movement is smooth and touch-first

Nothing jumps. Nothing snaps into a place it was not put. A drag that ends away from a
valid target returns the object where it came from, visibly, rather than teleporting.

The test is a finger on a phone, not a mouse in a headless browser. Every interaction is
suspect until it works with a real pointer sequence at 360 px wide.

## Adding an object must be cheap

Devices arrive one at a time and will keep arriving: a ventilator, a defibrillator, and
whatever comes after. If each one needs bespoke wiring, the series stops after the second.

So the object registry is the extension point: an object declares its form, its class
colour, its label content, the state it carries, and the effect it applies when placed or
removed. The ventilator is an object with settings, not a new subsystem.

## Queue, in the agreed order

1. Compose the monitor and the cupboard into the generated bay photograph, and establish
   the object layer while doing it. This is the piece being waited on.
2. Working monitor controls. Nothing inert: alarm silence silences and re-arms, limits set
   and fire at the value set, NIBP takes a real cycle, waveform selection changes the trace.
3. Monitor audio. SpO2 pitch tracking saturation continuously, alarm priorities. IEC
   60601-1-8 is the standard; it is paywalled, so if it cannot be opened, implement from a
   source that can be opened and say plainly that the standard itself was not read.
4. Oxygen on the shelf, so the guide step and the object agree.
5. ISMP high-alert treatment on noradrenaline and adrenaline: warning, full name,
   concentration prominent.
6. WHO hand hygiene at the basin, logged for the debrief.
7. The vials built by hand: glass, meniscus, fluid colour, regulated label content as real
   type, ISO 26825 band. Never generated imagery for a label.
8. The debrief, built from the action log: you did X, the patient did Y, this is what it
   means.
9. The second scenario, played to the same bar.

## Standing rules that are not negotiable

- No manufacturer branding on any drug packaging. Real form, accurate label, INN names,
  mg/mL, English.
- Colour is clinical safety data. One named system, cited, and where a class has no
  convention, say so in the interface.
- A standard appears on the page only when the product does the thing it governs.
- The word "accredited" never appears, including in the negative. No standards logos.
- No fabricated clinical credentials anywhere, including placeholder fields.
- The nurse in charge is a character inside the simulation and appears nowhere outside it.
- Nothing that looks like a control may be inert.

## How this gets tested before anyone calls it finished

The deadline is 10am and it is for something tested hard, not something that compiles.

Three conditions, because they are the conditions the users are in:

1. **360 px wide, on a phone.** Not 1280 in a headless browser. A suite that passes at
   desktop width is not evidence about a phone.
2. **Throttled.** 4x CPU throttle and a slow connection. Report the p95 frame time, not
   the median, because the median hides the frames that stutter. Watch that number every
   time geometry is added.
3. **One finger.** Real pointer sequences, drag from and to real targets, including the
   drags that should fail. Mouse events are not evidence.

Nothing is called finished until it has been run that way and every failure is either
fixed or written down with a reason. Failures that are written down go in the report, not
in a comment nobody reads.

## Where this stands

Built: `objects.ts` - the registry (`OBJECTS`), the place model (`cupboard`, `room`,
`patient`) and the `World` that owns which object is where. A move applies the leaving
effect before the arriving one, so removal always undoes what placement did. The bag and
the giving set are objects; the page draws from `world.at()` rather than its own booleans.

Tested at engine level, no DOM: `sim-objects-test.mjs` (place hangs the bag and starts the
infusion, take-down stops it and nothing is given afterwards, an unknown object is refused
rather than snapped somewhere, a reset returns everything to the cupboard) and
`sim-fluid-test.mjs` (a litre lifts MAP 11 and drops the rate 11 within five minutes,
holds, then fades over the next half hour).

Not yet objects: the pump and the drugs loaded into it, oxygen, the cannula and the
devices still to come. Each is a definition in `OBJECTS` plus a call into `engine.ts`.

Not verifiable in a headless capture yet: any click. The site's auth gate
(`dist/auth/ng-auth.js`, GATE_EVERY_ACTION) intercepts every control until a verified
session exists, so the drag and the bag take-down are tested against the engine and the
world, not through the page. The first thing to run when the preview path is reachable is
a real pointer sequence at 360 px: hang the bag, watch the run log, take it down.
