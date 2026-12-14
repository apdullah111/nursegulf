# Backdrop patch — read before applying

Applies to the `source` branch. Two things in it are not ordinary source edits.

## 1. The two posters are binary and they matter

`public/bg-poster-phone.webp` and `public/bg-poster-wide.webp` are replaced in this patch, and they
are binary files (`git diff --binary` carries them; if your tooling drops binary hunks, take the two
`.webp` files attached to the handover message and put them at exactly those paths).

They are not decoration. `index.html` preloads one of them by media query and paints it with the
first paint; `BgLayer` never creates a canvas at all for a reader who has asked for reduced motion,
or on a device the site's own gate reads as weak. **Those readers see the poster and nothing else.**
The posters committed before this patch are still frames of the *old* hand-written shader, so if this
patch lands without the new posters, a reduced-motion reader gets different artwork from every other
reader — a defect that only shows for people who asked for less motion, which is the worst kind to
find later.

If the posters have to be regenerated instead of taken from the patch, this is the method that
produced them: mount `createPaperField(host, { mood: 'section', settleAfter: 6.4, adapt: false })`,
wait for `stats().running === false` (the field freezes at 6.4 s), screenshot the canvas at 390x844
and 1280x800 (device scale 2 and 1 respectively, giving 780x1688 and 1280x800), and write WebP at
quality 80. Expected sizes are about 6.5 KB and 3.5 KB.

## 2. `npm ci` must run

`package.json` and `package-lock.json` gain one dependency, `@paper-design/shaders` pinned at
`0.0.84`. The documented build (`BUILD.md`) already runs `npm ci` from the committed lockfile, so
nothing else changes — but a publish that copies `dist/` without installing will ship a bundle whose
`BgLayer` chunk fails at runtime. If that happens the canvas never mounts and the poster stays, so it
degrades quietly rather than blanking the page.

## What is safe to revert

`src/bg/living-background.js` is deliberately left in the tree and no longer imported. Reverting the
backdrop is: point `src/bg/BgLayer.tsx` back at `createLivingBackground`, and restore the two
posters. Nothing else depends on the new module.
