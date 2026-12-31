# WG-03 — Legacy inventory and shared TSL retirement gates

**Finished.** The GLSL shaders, the inventory script and its review list described here were deleted by [GM-01](../../../docs/programme/statements/GM-01.md). This page is kept as history.

Issue [#508](https://github.com/wvsever/IceCrisis/issues/508). Inspection base: `0921502765c35076bc4a98b46bc9ed50f2953340`; pinned Three.js 0.188.0. Governing contracts: [rendering strategy](rendering-strategy.md), [GPU-02 shader architecture](shader-architecture.md). This increment extends, rather than replaces, GPU-02.

## Reproducible inventory

From game/: `node --experimental-strip-types ci/shader-inventory.ts > shader-inventory.json` (write the report outside the tracked source tree for CI review). Run `npm test -- tests/shader-inventory.test.ts` for the targeted regression. The report scans every supported source file under src, including nested effects and shared functions. Sorted source-relative file paths, 1-based marker lines, static local import/re-export edges, unresolved edges, direct legacy roots, their dependency closure and reverse consumer closure are emitted. Roots include legacy renderer references deliberately. Node/TSL and native WGSL candidates are recorded independently; a file may have several classifications. Cycles are finite. No renderer or graph is initialized by inventory generation.

This is a **lexical candidate inventory**, not a compiler or runtime material registry. Comments, type-only imports, and inactive branches may match; computed imports, aliases, shader strings without known markers, generated bundles, runtime attachments and shader chunks in dependencies need manual investigation. Relative paths outside src and non-source imports remain unresolved and must be reviewed, not silently counted as migrated. Dependency and consumer closures conservatively include non-shader modules. A disappearing marker is not evidence that a shader is unused or retired.

Direct source review confirms the original GPU-02 inventory and adds a missing direct patch: `pack-ice.ts` lines 189–192 use customProgramCacheKey, onBeforeCompile, vertex/fragment mutation and GLSL include replacement. Preserve its fracture strata appearance while the pack-node equivalent is qualified by its owner. `contact.ts` and `water-surface.ts` have no direct legacy material/patch markers in the inspected revision; review their role as shared data and source providers before changing consumers. No domain code is changed.

## Existing reusable interfaces (do not duplicate)

- SurfaceInputs/createSurface, heightBlend and airAmount: linear RGB, explicit metres, normal/ORM data textures, borrowed identity and validate-before-mutate updates.
- fresnelSchlick, absorptionTransmission and extinctionTransmission: explicit cosine, coefficient and distance contracts.
- latticeHash2D/valueNoise2D/fractalNoise2D: bounded cosmetic periodic noise and statically configured graph topology.
- ShaderCapabilities/ShaderRequirement and checkMaterialBindings: actual-backend admission and conservative fragment texture/sampler reservations.
- inspectWgsl and graph diagnostics: distinct native compilation and graph-construction evidence.
- measureShaderSource/summarizeShaders/compareShaderBaselines: lexical complexity and actual-backend cold-start baseline comparison, not GPU instruction or timing metrics.

Use the existing material interface where semantics agree. For a graph extension, declare coordinate space (pre-skin local/post-deformation world/view), units, texture colour space, sampler/UV contract, required features and limit reservations; capture actual backend and quality profile. Keep graph topology stable for uniform updates, rebuild/dispose for changed immutable resources, and avoid global ShaderChunk mutation on the node path. Preserve deterministic gameplay independently.

## Retirement gate and WebGL backend investigation

Existing GPU-02 browser fixtures exercise actual WebGPURenderer with forceWebGL and the requested WebGPU backend. The historical #447 receipt has both languages for controlled domain graphs; it does not qualify every live pass. At the inspected base, node-presentation.ts directly waits on the WebGPU device queue and uses GPUTimer. Thus the current playable node presentation cannot simply be declared compatible with the forced WebGL backend; WG-01/02 must own backend-independent submission/lifecycle adaptation.

For each candidate, identify exact current legacy callers and shared dependencies; nominate one domain owner; preserve old path while adding a shared graph; capture actual backend/renderer identity, positive rendered pixels and native compile diagnostics for both supported backends; verify negative feature admission, stable uniforms, bounded bindings, resource ownership and matched gameplay readability. Compare generated shader baseline only within like scenario/backend/context; physical GPU targets need reviewed laptop measurements. Record exact commit/run, remaining fallback-specific differences and rollback path. Remove only the reviewed consumer after acceptance and update the inventory expectations with the retirement evidence. Do not remove the supported WebGLRenderer path or change default selection without owner approval and WG-10/GPU-10 qualification.

Coordination: WG-01 owns backend admission, WG-02 lifecycle, WG-04/05 and domain owners own respective live graphs, PB-09 owns bear fur. WG-03 owns shared infrastructure and the inventory. No domain PR, canonical asset, quality defaults, CI workflow or renderer behavior is modified here.

## Evidence status

Static inspection is not an exhaustive manual audit or measured GPU improvement. The automated scanner and its tests are new; require exact-head CI before claiming verified closure. Existing GPU-02 receipts are historical, not evidence for this revision. Remaining work includes review of generated inventory, domain adoption/retirement, live forced-WebGL node session and physical hardware qualification. No performance number or visual acceptance is claimed.

## Reviewed roots and executable gate

`game/ci/shader-retirement.ts` holds the review of every legacy root: a material, a source of GLSL that others build on, part of the renderer, or a mere mention in a comment, with its TSL counterparts. `tests/shader-inventory.test.ts` fails when a root is not reviewed, when a reviewed one loses its markers, or when a counterpart is missing or not loaded by `node-scene.ts`. It also pins the seven legacy materials that the node scene still imports helpers from; those helpers have to move out before the files can go. This corrects the list above: `contact.ts`, `water-surface.ts`, `aurora.ts` and `atmospheric-scattering.ts` are GLSL sources, and `moonlit-fish.ts` patches materials. The gate checks code only. Evidence from the browser, from real graphics cards and the approval of the owner stay necessary, and both renderers are kept.

The live node scene does run on the WebGL backend of `WebGPURenderer`: `gpu-ci/live-scene.spec.mjs` draws the real `SceneView` there, in all four lights. Three has no device for that backend, so the fixture answers for the queue with `gl.finish()` and reports no timestamps. The game itself still opens only a WebGPU device or the legacy renderer; offering the forced backend to players remains with WG-01 and WG-02.

Laws that stood in several copies now stand once: the haze curve of `film.ts` and `shaders/atmosphere.ts`, the colours of the sea (`ocean-palette.ts`), what the night leaves of daylight colours (`underSky`, `speckLight`), and the noises of far icebergs, pack ice and slush (`shaders/noise.ts`). GLSL and TSL forms of the waves, the sea recipe and the northern lights remain two texts, held together by the picture comparison.
