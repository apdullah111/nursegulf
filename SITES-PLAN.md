# Sites: the registry, the placeholder, and what the art has to fit

Working note. Not shipped. Written 2026-12-08, after the decision that the hands and the
lower body are their own renders and that the simulator is not blocked on them.

## Why it is a registry and not a zoom

The bay photograph is 900x1125 and the patient's hand in it is about 90x110 px, in shadow, at
the edge of the frame. At 360 the photograph is displayed about 348 CSS px wide, so the hand
is about 35 CSS px, 70 device pixels. A cannulation site needs the entry point, the skin
tent and the flashback at 400 to 600 px. A crop and a scale of ninety pixels is empty at the
size a nurse works at.

So a site is a record, not a magnification:

    id, label
    where it is on the patient (for the zoom's origin)
    the box the art must fill: width, height, and the fraction of the box the target takes
    what may be done there (the legal procedures, each with its own preconditions)
    what it looks like at rest, during each procedure, and after each one
    what the engine must change when the procedure happens

## The surface, and why the monitor is a strip

At 360 the stage is 348x420 and the cupboard drawer already opens over it, so a camera
push-in inside the stage leaves about 200 px for a site that needs the full width. The site
therefore opens as its own surface: full width, the bay recedes to a remembered position,
and the monitor comes across as the live strip the cupboard already uses when it covers the
bay - four numbers and the alarm line, reading the same values rather than a copy.

The engine does not change. It keeps running while a surface covers the bay, which is how
the drawer already works, so a line pulled at the site can raise the heart rate while the
nurse is looking at the hand.

## Three constraints from the direction given

1. **The zoom is a move, not a scene change, and it must be interruptible.** Tap back halfway
   through the push-in and the bay is where it was and the model has not moved. A transition
   that traps a nurse on a screen she did not mean to enter is worse than a hard cut.

2. **The strip must not eat the site.** Measured: if the four numbers and the alarm line take
   more than about a fifth of the site surface's height, shrink the type or move the strip
   rather than shrinking the hand. The hand is the reason the surface exists.

3. **The placeholder carries the real dimensions, in one named constant.** Width, height, and
   the fraction of the box the cannulation target occupies, so the render is a file swap
   against a known box rather than a layout pass. If the art arrives at a different aspect
   ratio, that is a number to see and argue about, not something found by eye.

The site header carries two things and nothing else: back to the bay, and the alarm line.

## The first loop to build, because it needs no art

Pull the line and the site weeps; it keeps weeping until it is held; it stops when it has been
held long enough. On a placeholder box this is entirely behaviour:

- a bleeding rate that decays only while pressure is applied;
- blood loss accumulating into the patient's own volume, so the numbers move;
- a visual that says how much has been lost, drawn as shapes on the placeholder;
- cotton as an object that is used up, so the loop has a cost.

Everything about it is checkable with numbers before a single pixel of the hand exists.

## Order

1. the touch-target audit to zero (36 of 47 controls are under 44 px at 360)
2. reconstitution with concentration as a first-class quantity
3. drip rate, blood draw, ABG - the ABG only if the gas model earns it
4. the site registry and the cannula site on a placeholder, with the bleeding loop
5. the hands as renders, dropped into the box

Nothing here touches the arrest path.

## Before all of this: the patient has to deteriorate on his own

The deploy agent measured the built site: two ways into the arrest (MAP under 25 for 20 s, or
SpO2 under 60 for 45 s), then ninety-five seconds at 4x of doing nothing, and the numbers moved
54 to 51 and 91 to 93. A scenario where doing nothing is safe teaches the most dangerous thing
an ICU simulator can teach.

Motivating measurement, this bay, no intervention: MAP 54 at 95 s and 51 at 8 minutes, no
arrest at any point. That is the bug.

The fix is untreated sepsis, not a timer. A driver outside engine.ts lowers the patient's own
vascular tone and raises lactate while he is untreated; the baroreflex, the lactate clearance
and the arrest thresholds already in the engine do the rest, so nothing in engine.ts changes.

Measured with a driver that removes 0.03 of tone per second while untreated:

  nothing done          arrest at 185 s of sim time (3 min 5 s; 46 s at 4x)
  fluids only           no arrest in 600 s, MAP 62, HR 130
  fluids + noradrenaline no arrest in 600 s, MAP 74, HR 115

The judgement call in that, and it needs to stay: the drift progresses only while untreated.
A treated patient stops sliding. Without that, a pressor multiplies a tone that has already
gone to zero and the nurse who does everything right still gets a pressure of 29 - the
fragility that punishes good treatment.

### Decisions on the fluid curve (given 9:50)

- **The second bag stays a real action with a real time cost.** Do not raise the bag to two
  litres to make a harness simpler: hanging a second bag is something a nurse does with her
  hands, and the pause it creates is part of the scenario.
- **Over-resuscitation costs, and the mechanism is the lungs.** This man given three litres
  for a 2,340 mL deficit develops pulmonary oedema, and it shows as saturation falling while
  the pressure is still acceptable - the opposite failure to the one he started with. Build it
  after the bag work, and it is the first thing that gives the gas model a reason to exist.
- **Penalise the physiology, never the volume.** Three litres in a young trauma patient still
  bleeding is right; three litres in this man's lungs is not. An engine that punishes the
  number rather than the consequence teaches the wrong rule.
- **Report, for the over-target arm, whether saturation is what falls and by how much.** That
  is the number the whole fluid story is judged on.

Arms to measure: nothing, token 100 mL, one bag (1,000 mL), target 2,340 mL across two bags,
past the target across three - each also with the pressor.

What is already measured, with the drift written as deficit against the target:

    0 mL       arrests at 185 s
    100 mL     arrests at 200 s (slows it by 15 s, does not stop it)
    1,000 mL   no arrest, MAP 28, HR 168 - alive and under-resuscitated

### The box, measured by the asset agent (9:58)

In the bay the patient's forearm is about 95 px across at the wrist, which is roughly 16 px per
centimetre; his hand across the knuckles is therefore about 135 px. A 360-wide panel showing a
whole hand at the scale a cannulation site needs would be more than twice the scale of
everything else in the photograph and would read as a hand held up in front of the camera. So
the site cannot be an inset inside the bay at any scale.

The frame is a close-up of the wrist and the back of the hand: at 348 CSS px of width the
dorsum fills the frame, the wrist enters at one edge and the knuckles sit at or past the other,
which gives the cannulation site about 200 px to be worked in.

Two consequences:

- The bay's patient already has a cannula taped at his wrist with tubing up the forearm,
  visible at 900 px. The site panel's first state is that cannula - taped, dressed, tubing
  leaving frame the same way - so the exercise starts at removal rather than at insertion.
- The placeholder is a wrist-sized rectangle, not a hand-sized one. Built at the right crop,
  the interaction is right when the render arrives instead of needing a second pass.
