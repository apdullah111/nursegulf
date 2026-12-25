# The bay photograph: the record the code points at does not exist

Found 13 Dec 2026, 03:24 EET, while answering a provenance question about the patient photograph on
/sim/.

## What is there

- The image is `src/sim/bay-photo-room.webp` on the `source` branch, built to
  `assets/bay-photo-room-BPvKM_nQ.webp` (19,740 bytes, VP8 WebP, no EXIF, no XMP, no ICC block).
- `src/sim/Bay.tsx`, lines 14-15, says: "The photograph is generated, not licensed stock, so there
  is no real patient in it. Its prompt is recorded in OBJECT-MODEL.md so it can be reproduced."
- The first sentence holds. The second does not: `src/sim/OBJECT-MODEL.md` refers twice to "the
  generated bay photograph" (in the object model, and as queue item 1) but carries no prompt, no
  model, no service and no date.
- The image is not in `credits/assets.json` (498 entries, hospital and interview imagery) and not in
  `docs/photo-licence-todo.md` (one open item, the Cleopatra Hospital cover). For a generated image
  that is defensible, but nothing records that the omission is deliberate.

## Option A, preferred: write the record

Append to `src/sim/OBJECT-MODEL.md`, under a new heading, filling the fields from whoever ran the
generation. Nothing here can be invented: the prompt has to come from the machine or the person that
made the image.

    ## The bay photograph

    `src/sim/bay-photo-room.webp` is generated, not licensed stock, so the patient in it is not a
    real person. It was produced on <date> with <service and model>. The prompt, as run:

    > <prompt, verbatim>

    Reproducing it exactly also needs the service's settings at the time: <aspect ratio, steps,
    seed or reference image, and anything else the service exposes>.

## Option B, if the prompt cannot be recovered: make the comment true

Replace the second sentence of the comment in `src/sim/Bay.tsx` with:

    The photograph is generated, not licensed stock, so there is no real patient in it. The
    generation record was not kept, so it cannot be reproduced exactly.

## Why it is worth the paragraph

A comment that says a record exists in a named file, when that file does not carry it, is the same
species of failure as a green check that measures less than its name: the next reader trusts it and
stops looking. Either the record is real or the sentence says it is not.

This note is a hand-off, not a change: the guardian does not edit site content or push.
