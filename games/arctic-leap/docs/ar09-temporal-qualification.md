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

Run `npx vitest run tests/picture/temporal-sequence.test.ts` from `arctic-engine/`, where the code is now, and `npx vitest run tests/temporal-frames.test.ts` from game/. Tests cover bounded jitter, projection math, replay/resize/cut/model/lighting/device-loss invalidation, stale async tickets, failures, overlap and terminal disposal. Actual runtime qualification, image evidence and performance costs remain unmeasured.

## Increment 3a — static native reprojection kernel (baseline 048a92ec59b1f801585a3364fb02a6eb79e93556)

The shared TSL kernel maps a current sample's top-left normalized UV and standard (non-reversed) WebGPU device depth through previous VP × inverse(current VP). It returns previous UV, expected previous device depth, signed current-minus-previous UV velocity, and geometric validity. It rejects clear/far depth, offscreen and behind-camera candidates, and near-zero clip w. Invalid outputs are zeroed; the caller must branch on validity, not sample history at (0,0). The CPU helper uses actual native camera matrices and rejects singular/nonfinite transforms. Tests exercise perspective camera movement, jitter signs and rejected coordinates.

The dedicated Playwright numeric witness uses the same TSL graph on an actual native WebGPU renderer, reads bounded RGBA8 diagnostic output for independently specified cases, captures generated WGSL and forbids silent fallback in the explicit WebGPU fixture lane. It is not a game screenshot, GPU timing measurement or validation of a live depth attachment. From `arctic-engine/`: `npx vitest run tests/picture/temporal-reprojection.test.ts`; from game/: `GPU_CI_BACKEND=webgpu npx playwright test --config playwright.gpu-fixtures.config.mjs ar09-temporal-reprojection.spec.ts`.

This is a static-surface kernel, not full scene motion-vector coverage. Do not feed transparent water, hair, deforming/skinned objects, particles or sky through the static approximation without explicit classification; geometric validity is not disocclusion/visibility validation. No runtime pass activation, extra render targets, jitter, motion vectors for moving objects, history blending or WebGL 2 behavior change. Next: derive motion/depth/coverage from the actual presented geometry, ensure generation-scoped previous transforms, then qualify disocclusion and clipping with matched original frames. Software fixture evidence is not physical-device performance.

## Increment 3b.1 — generation-bound rigid motion and raster depth (baseline 7dc3a7c4c0602bb9ba245c57b86d40ed7820b545)

Main now permits two outstanding presentation tickets and commits only an ordered completed prefix. A new per-object rigid snapshot owner uses exact pending-ticket identity, clones submitted MVP matrices, retains at most the adjacent snapshots during ordered submission, and returns a reprojection transform only if the immediately preceding sample is committed in the same generation. Missing, invalid, uncommitted and reset predecessors fail closed. No automatic static classification, scene traversal or inference of skinned/transparent motion. Callers must replace the owner when geometry, material coverage or object identity changes and stage at main-pass submission, not after later simulation mutations.

An isolated native WebGPU fixture renders a moving opaque plane into a real single-sample depth texture; its diagnostic TSL samples that texture and computes rigid reprojection and signed UV motion. Independent analytic expectations check actual surface depth, motion direction and magnitude, clear-depth rejection and replay-reset rejection. It is registered in the existing mandatory TSL fixture suite. From game/: `npx vitest run tests/temporal-rigid-motion.test.ts`; `GPU_CI_BACKEND=webgpu npx playwright test --config playwright.gpu-fixtures.config.mjs ar09-rigid-depth.spec.ts`.

This is a candidate for actual browser qualification, not a claim that the fixture has passed. Gameplay's 4x MSAA target, mirror, output transform and timing are unchanged. Multisample depth resolution, full-frame attachment binding, moving floe admission, skinned/deforming fur velocity, coverage for transparent water/particles, previous depth and occlusion validation remain separate gates. Do not feed untracked pixels into a static or rigid approximation. No history blending, active jitter, visual improvement or hardware cost has been established.
