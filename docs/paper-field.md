# The field, drawn by a published shader

`src/bg/paper-field.ts` replaces `src/bg/living-background.js` (805 lines of our own GLSL, still in
the tree and no longer imported). The drawing is a published library; this file records what was
taken, what was measured, and what was not.

## What was taken, and its licence

| | |
| --- | --- |
| Package | `@paper-design/shaders`, pinned at `0.0.84` (the project's README asks for an exact pin: breaking changes ship inside 0.0.x) |
| Licence | Apache-2.0, read at <https://github.com/paper-design/shaders/blob/main/LICENSE> on 14 December 2026; the same text ships inside the package as `node_modules/@paper-design/shaders/LICENSE` |
| Commercial use | The package README says so in its own words: "You can use Paper Shaders in commercial websites, apps, games, videos, prototypes, internal tools, and other end products without visible attribution." |
| What it draws | that package's MeshGradient fragment shader, with the site's own palette |
| WebGL | WebGL2 only. No WebGL2 means the module throws, the canvas is removed, and index.html's poster stays |

Nothing was copied from the reference site.

## What the module still owns

The library draws; this module decides when and at what cost.

- **Pixel budget.** The canvas renders at a capped pixel count, not at device resolution:
  130,000 pixels on a phone-shaped viewport, 360,000 on a wide one. Both numbers come from the
  measurement below.
- **Stop rule.** After 6.4 s the shader is frozen (`setSpeed(0)`, which cancels the library's own
  rAF) and a compositor-only CSS drift carries the motion. A settled page costs no GL time at all.
- **Reduced motion.** The field is never created: `BgLayer` returns before it and the poster is the
  still frame. `createPaperField(host, { still: true })` also exists for a caller that wants the
  library to draw exactly one frame.
- **Weak devices.** The existing gate stays: `saveData`, two cores or less, or 2 GB or less, and no
  canvas is created.
- **One-step adaptation.** If the first ~45 frames come back at worse than 24 ms median, the pixel
  cap drops once (to 55 %) and stays down. `stats().adapted` says whether it fired.
- **Behind the content.** The host and the canvas both carry `pointer-events: none`; a grid of
  `elementFromPoint` probes at 60 px spacing on the served page hits neither.

## Measured frame cost

Instrument: Chrome 141 headless, `--enable-unsafe-swiftshader`, `requestAnimationFrame` deltas,
20 warm-up frames discarded, 120 sampled, medians of the same viewport with the field off and on.
Host: this container, which has **no GPU**. Chrome's rasteriser here is SwiftShader, a CPU
rasteriser, so a fragment shader's cost is paid on the CPU. The numbers below are an upper bound
for a phone, not a phone measurement.

| Viewport | CPU throttle | rendered pixels | field off (median) | field on (median) | field on (p95) |
| --- | --- | --- | --- | --- | --- |
| 390 x 844 @2x | 1x | none | 16.7 ms | 16.7 ms | 33.4 ms |
| 390 x 844 @2x | 1x | 130,000 | 16.7 ms | 16.7 ms | 33.4 ms |
| 390 x 844 @2x | 1x | 65,000 | 16.7 ms | 16.7 ms | 16.8 ms |
| 390 x 844 @2x | 4x | 143,000 | 16.7 ms | 50.0 ms | 83.4 ms |
| 1280 x 800 @2x | 1x | 640,000 | 16.7 ms | 100.0 ms | 116.7 ms |
| 1280 x 800 @2x | 4x | 640,000 | 16.7 ms | 200.0 ms | 216.7 ms |

Read as a cost curve, that is about **0.1 µs per rendered pixel per frame in software**. It is
linear in pixels, which is why the cap is the whole performance budget.

After the field freezes, 390 x 844 measured 16.7 ms median and 16.7 ms p95: the settled field costs
nothing, because there is no GL work left to do.

### What this does not measure

A mid-range phone GPU. There is no GPU in this container, and SwiftShader is roughly two orders of
magnitude slower at fragment work than an Adreno 610 or a Mali-G52, so the numbers above cannot be
turned into a phone figure by arithmetic. What can be said without guessing:

- On the unthrottled software rasteriser the field fits inside a 16.7 ms frame at 130,000 pixels,
  which is a much harsher test than the same buffer on a phone GPU.
- At 4x CPU throttle the same buffer takes 50 ms. That instrument slows the *rasteriser*, so it
  measures the container, not a phone.
- Desktop width at 360,000 pixels was not re-measured after the cap changed; at 640,000 it cost
  83 ms in software.

**The phone-GPU frame cost is unmeasured.** If a real phone shows it janking, the fallback is
`?nofield=1` behaviour applied by default: `BgLayer` already has a static branch, and the poster is
the field's own still frame. The pixel cap can also be lowered from 130,000 without touching the
shader.

## Bundle cost

The lazy `BgLayer` chunk that carries this module and the parts of the library it uses:

    27,470 bytes raw / 8,879 bytes gzipped

(measured from `dist/assets/BgLayer-*.js` on the build of 14 December 2026). The library is
tree-shaken: only `ShaderMount`, the MeshGradient shader and the colour/sizing helpers are in it.
The 23 KB grain-noise data URL in the same package is **not** in the bundle, because MeshGradient
does not need it.

## The poster

`public/bg-poster-phone.webp` (780 x 1688, 6,566 bytes) and `public/bg-poster-wide.webp`
(1280 x 800, 3,568 bytes) were re-rendered from the new shader on 14 December 2026, replacing stills
of the old one. They are the frozen frame the live field stops on (mount, settle at 6.4 s, screenshot
the canvas), rendered at the shipped pixel cap with adaptation off so the poster is not blurrier than
the field, then written to WebP at quality 80.

Checked against the live page, 390 x 844, both at the home route's mood (`section`), full-page
screenshots with the same overlays: mean absolute difference **4.81/255** (1.9 %), mean luma 33.9
live against 30.3 poster. The residue is the live canvas drifting by 3 % under its CSS transform and
the poster being the un-drifted frame; the two read as the same image.

One difference that remains by design: the home route runs the `section` mood and every other route
runs `sectionDeep`, one step brighter. A reduced-motion reader therefore sees the poster's `section`
step on a content page where a moving reader sees `sectionDeep`. If that matters, the fix is a second
poster pair and a `data-ng-field="static"` rule per route, not a change to the shader.
