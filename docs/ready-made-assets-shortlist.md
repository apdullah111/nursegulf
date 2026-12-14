# Ready-made libraries and assets worth adopting

Standing document, 14 December 2026. It answers the request of 7 December: stop hand-building
formats and graphics, and use published libraries instead. Five items, ranked. Only item 1 is
adopted; the other four are for a decision, not a queue.

Judged against `docs/world-class-standard.md`. A library that moves no clause in that document is not
on this list, because "it is well made" is not a reason to add a dependency.

## How to read the bundle costs

The bundle figure for **item 1 is measured**: it is the gzipped size of the lazy chunk that actually
ships it, read off a build. The figures for **items 2 to 5 are npm's own unpacked package sizes**, not
built and not gzipped. Unpacked size includes tests, source maps, TypeScript declarations and often
several module formats, so it overstates what a tree-shaken build would carry, usually by a large
factor. Nobody should treat those four numbers as a bundle budget; each needs a real build and a
measurement before it is adopted, which is exactly what the WC-D clauses demand.

---

## 1. `@paper-design/shaders` 0.0.84 — adopted

- **Licence:** Apache-2.0. Read at <https://github.com/paper-design/shaders/blob/main/LICENSE> on
  14 December 2026. The package README states commercial use without visible attribution.
- **Replaces:** `src/bg/living-background.js`, 805 lines of our own GLSL and its injected CSS. The
  site-wide field is now that library's MeshGradient shader with our palette; our code owns only the
  pixel budget, the freeze rule, the reduced-motion path and the fallback.
- **Bundle cost:** 8,879 bytes gzipped, measured in the lazy `BgLayer` chunk of the 14 December
  build. Tree-shaken to the shader, the mount and the colour/sizing helpers.
- **Clause it moves:** WC-D1 and WC-D2 — the field is a capped-pixel canvas that freezes itself
  rather than a hand-tuned shader with no stated budget.
- **Shipped in:** the backdrop patch of 14 December 2026. See `docs/paper-field.md`.

## 2. `motion` 15.0.2

- **Licence:** MIT. Read at <https://github.com/motiondivision/motion/blob/main/LICENSE.md> on
  14 December 2026.
- **Replaces:** `src/motion.tsx` and `src/analytics-motion.tsx`, 385 lines of our own
  requestAnimationFrame tween and spring code, plus the `prefers-reduced-motion` branch each call
  site currently repeats.
- **Bundle cost:** 1,110,443 bytes unpacked per npm. Not built, not gzipped, not a budget.
- **Clause it moves:** WC-E1 (reduced motion handled in one place instead of per call site) and
  WC-D1.
- **Before adopting:** measure it in a lazy route chunk. It must not enter the entry chunk.

## 3. `recharts` 3.11.3

- **Licence:** MIT. Read at <https://github.com/recharts/recharts/blob/master/LICENSE> on
  14 December 2026.
- **Replaces:** the hand-built SVG charts and animated bars in `src/Analytics.tsx` (298 lines) and
  `src/analytics-motion.tsx` (222 lines).
- **Bundle cost:** 8,951,517 bytes unpacked per npm. Not built, not gzipped. This is the largest
  item here and the one most likely to fail a real budget; it belongs behind its own lazy route.
- **Clause it moves:** WC-D2 (desktop frame time) and WC-C2 (a dashboard that renders without our
  own chart maths).
- **Before adopting:** a measured pixel and byte budget for `/analytics`, at 1280 and at 390.

## 4. `@dnd-kit/core` 6.3.1

- **Licence:** MIT. Read at <https://github.com/clauderic/dnd-kit/blob/master/LICENSE> on
  14 December 2026.
- **Replaces:** the hand-written drag and drop in `src/sim/Sim.tsx` (shelf, drawer, fluid bags).
- **Bundle cost:** 1,066,148 bytes unpacked per npm. Not built, not gzipped.
- **Clause it moves:** WC-B3 (a simulator interaction that behaves the same for pointer, touch and
  keyboard instead of one of the three).
- **Before adopting:** it has to keep the simulator's own feel; the shelf's drag is part of the
  product, so this is a re-implementation, not a swap.

## 5. `embla-carousel-react` 8.6.0 — a product decision, not a swap

- **Licence:** MIT. Read at <https://github.com/davidjerleke/embla-carousel/blob/master/LICENSE> on
  14 December 2026.
- **What it would replace:** the autoplay crossfade in `src/gallery.tsx` (223 lines: a 4 s dwell
  timer, a compositor-only scale drift, phase classes, prev/next, dots, and a swipe read as exactly
  one step).
- **Bundle cost:** 50,629 bytes unpacked per npm. Not built, not gzipped. It is the smallest item on
  this list.
- **Clause it would move:** WC-E1 and WC-D1, for the same reasons as item 2.
- **Why it is ranked last despite being smallest:** our gallery is deliberately *not* a scroller.
  `gallery.tsx:165` says so in the code: "A swipe is a step, not a scroll: the frame owns horizontal
  movement (`touch-action: pan-y`)." It has no momentum, no snapping and no edge behaviour, because
  the design says a photograph is a step. Adopting Embla would not preserve that feel; it would
  replace it with a scrolling carousel. So the question is whether the gallery should stay a
  crossfade, which is a design decision, before it is a question about which library draws it. Do not
  order this one on the strength of its size.

---

## Considered and rejected

- **A 3D asset pack for the simulator.** Licences on medical model packs are per-model and mostly
  unclear, which fails WC-F2 before it starts.
- **An icon set.** `@tabler/icons-react` is already a dependency and already used.
- **A CSS animation library.** The site's own CSS is smaller than any of them.
- **A form library.** Mantine already ships the form primitives and is a dependency.
- **A physics or particle engine.** Nothing on the site needs one; the field and the hero are one
  shader each.
