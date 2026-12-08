# The hero heart: what the asset carries, and what it cost to find out

Written after a night spent trying to take the specimen from "plausible CG" to "photograph".
Read this before repeating the experiment.

## What the model actually is

`public/models/heart.glb`, 675,520 bytes, is the Human Reference Atlas "Heart, Male" derivative.
Read directly from the GLB (not inferred):

- 6 meshes / 6 primitives, named: `right-atrium-wall`, `ventricular-wall`, `tricuspid-valve`,
  `superior-vena-cava`, `pulmonary-trunk`, `ascending-aorta`.
- Vertex attributes: **POSITION, NORMAL, `_TISSUE`** and nothing else. `_TISSUE` is a VEC4 of
  unsigned bytes per vertex (2,305 vertices in the first primitive).
- **No TEXCOORD / no UV set. No images. No textures.** Six materials, named `artery`, `pulmonary`,
  `vein`, `muscle`, `atrium`, `valve`.
- The coronary network visible on the wall is painted into the vertex colours. It is not modelled,
  and there is no more vessel geometry in the file to show.

So: accurate geometry, no surface information. That is the whole constraint.

## What we tried, and what it cost

Measured on a 2 vCPU software-raster box (SwiftShader), heart only, frames stepped through the
same `draw(t)` the loop uses. Treat these as order of magnitude: two runs of the same build varied
by up to 50%.

| build | what it added | 360 | 1280 |
| --- | --- | --- | --- |
| `background` e9a660d (shipped) | physical material, clearcoat, generated grain, warm rim | - | - |
| `heart-photographic` b76f7df | triplanar detail + real HDRI + film vignette | 260 ms/frame | 391 ms/frame |
| same, environment disabled | | 155 ms/frame | - |
| `heart-lean` 670bc4f | triplanar detail only, site lighting, no coat, no env | 271 ms/frame | 444 ms/frame |

The HDRI was about 40% of the photographic build's cost; the triplanar sampling was the rest. Neither
fitted the budget, and neither looked better than the shipped material at the size the heart is
drawn - a white studio HDRI in a near-black teal page turns the specimen pink.

**Triplanar does remove the UV requirement.** It samples a texture on three axes and blends by the
normal, so a segmented mesh with POSITION and NORMAL can be textured without unwrapping. That part
of the idea was right. It is simply not affordable here, and it was not what was missing.

## What was actually missing: size

The heart was drawn at 186x232 CSS px on a phone and 256x320 on desktop. At that size nobody reads
a surface, they read a silhouette and a colour. Enlarging it costs nothing at runtime:

- phone: stage cap 240 -> 300, width 58% -> 94% => 300x375
- wide (>=1120px): art column 256 -> 320, stage cap 264 -> 320 => 320x400
- 420 on desktop is not available: the hero row is 1064 wide, the cards take 280, so a 420 heart
  leaves the copy column 316 and the headline breaks into five or six lines. 320 leaves 416.

## If someone wants to try again

Order of value, highest first:

1. A bigger stage still, by moving the cards below the copy at >=1120px. Free at runtime.
2. Baked albedo/roughness/normal maps for this mesh, which needs a UV unwrap or a triplanar bake
   done offline rather than per pixel. That is a modelling job, and it is the only route to a
   photographic result.
3. `_TISSUE` driving per-tissue colour and roughness on its own, without triplanar. Cheap, honest
   data, and probably the best remaining gain per millisecond.

Do not re-run the HDRI experiment in a dark site without changing the environment to match the page.
