# AR-09 — temporal presentation qualification, increment 1

Baseline: `c8bdf2e26c285190f280a2d653c3a8221e1142d3`. See [rendering strategy](rendering-strategy.md) and [visual playtesting](visual-playtesting.md).

## Observed implementation

Three.js 0.188.0 is pinned. Native `NodePresentation` renders to a four-sample half-float scene target, then applies the selected output transform on a full-canvas quad; the adaptive resolution controller already fences stale timing samples. Legacy WebGL 2 uses renderer antialiasing and the existing film curve. These are spatial anti-aliasing and presentation mechanisms, not temporal AA. Do not expand legacy GLSL. No history or motion-vector pass was observed in the inspected native presentation code.

## Evidence first

Retrieve matched original VPT-01D scenario artifacts with their receipts, on the same backend, camera, environment, replay and model. From game/:

```sh
node e2e/ar09-temporal-screen.mjs /path/to/before/animation /path/to/after/animation > /tmp/temporal-screen.json
npx vitest run tests/ar09-temporal-screen.test.mjs
```

The optional offline command reuses VPT's provenance and matched-revision verification, rehashes each original, decodes bounded opaque RGB/RGBA PNGs and reports per-window adjacent-tick RGB changes and three-frame reversal magnitude. Sparse samples are skipped rather than treated as adjacent frames. It does not alter original bytes or require a GPU, paid runner or external request. The test fixtures are synthetic and are not visual evidence. CRC is not independently checked by the decoder; SHA-256 binds original bytes to the capture receipt. Colour management is not applied: measurements are encoded RGB values. A reversal may arise from genuine motion, occlusion, snow or water; a low value may result from blur. Review originals and per-region evidence independently. Matching VPT receipts do not authenticate artifact origin. Existing low-quality VPT motion profiles are a baseline, not a high-quality temporal qualification.

## Subsequent implementation gates

- Coordinate with WG timing/resource owners and AR-01. Extend the single native presentation path, preserving first-frame fences, mirror ordering, linear HDR and the final output transform. Investigate pinned Three.js TSL temporal nodes before implementing bespoke compute.
- Jitter only the presentation camera, restore the projection even on failure, never jitter authoritative gameplay/cue cameras or planar-reflection state inadvertently. Produce previous/current camera and object motion including skinned/deforming fur; explicitly mark untracked pixels reactive. Validate depth and motion, reject out-of-bounds history and disocclusions, clip to a current neighbourhood, and cap history contribution on transparent water, hair and particles.
- Make history generation-scoped: camera cuts, resize/density changes, model/replay/lighting resets, device loss and disposal invalidate it. Fixed jitter phase and warm-up/sample counts for capture; distinguish stationary accumulation from gameplay reprojection. Do not count unpresented frames as samples.
- Keep existing spatial MSAA fallback, no dependency on compute for WebGL 2. Exposure, bloom and optional motion blur/DOF must remain independently controllable; disable aesthetic blur for anatomical inspection. Review tone mapping and colour management for a single output transform. No invented hardware budget.
- Use actual forced native WebGPU and WebGL 2 screenshots and matched consecutive PNG evidence, stationary and moving camera runs, fast fur/ice/ocean motion and disocclusion scenes. Record exact head, model, backend, render dimensions, timing provenance and reset events; separately obtain physical-device timings. Coordinate AR-02–08, AR-10–12 and VPT capture owners. Independent reviewer checks clarity, shimmer, trails and contact detail. No numerical threshold or artistic approval without reviewed evidence.

This increment implements offline diagnostics only. It does not activate temporal accumulation, jitter, motion vectors, reprojection, reactive masks or cinematic effects, nor establish visual or performance improvement.

## Increment 2 — presentation sample lifecycle (baseline 70ba77696fcb2d68d2ad3308a19d1d3544cf99a6)

The native presenter now owns a CPU-only temporal sequence. It allocates no history textures and changes no projection, shader, pass ordering, output transform or WebGL 2 behavior. A generation-scoped ticket advances only when the existing presentation promise reports success after the queue fence. A failed or overlapping frame, actual scene/canvas resize, replay reset, isolated diagnostic redraw/cut, disposal or observed device loss fences stale tickets. Replacement scenes have a new sequence; do not copy old device history through recovery. Model and lighting are constructor-scoped in the current SceneView; future live swaps must explicitly invalidate. General gameplay camera cuts still require an explicit event contract; ordinary camera movement is not a cut. The diagnostic redraw hook is intentionally separate from VPT-01B's camera-sequence implementation (#782).

The pure Halton(2,3) eight-sample cycle and clip-space projection-copy helper establish deterministic phase and actual target pixel units. Neither is applied to rendered cameras yet. A future temporal pass must use an isolated presentation projection and its corresponding inverse, preserve the unjittered mirror and evidence cameras, and qualify motion/depth/reactive-mask contracts before activation. A completed queue fence establishes the existing presentation contract, not physical scanout or independent visual acceptance.

Run `npx vitest run tests/temporal-sequence.test.ts` from game/. Tests cover bounded jitter, projection math, replay/resize/cut/model/lighting/device-loss invalidation, stale async tickets, failures, overlap and terminal disposal. Actual runtime qualification, image evidence and performance costs remain unmeasured.
