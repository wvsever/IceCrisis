# PERF-04 — WebGPU startup and resource preparation

## Scope and evidence (1 January 2027)

Inspected main `c60b335dc0541822030876cdf76b85cbbddd7afa`, root and engine instructions, AE-02, the rendering strategy and actual Actions job logs. This increment changes only shared texture preparation (Ice Race, Last Bear Standing, Arctic Rescue, per gpu/README). Last Ice uses the shared renderer but not this preparation path; Arctic Leap has its own startup. No active PR was returned by the repository's open-PR listing at inspection time. AE-02 owns the shared renderer; GM-01 owns Arctic Leap's adoption; AE-10 owns browser diagnostics. PERF-03 owns browser/context reuse. No pipeline, effect, quality, asset, gameplay, device-admission or stage change.

Actual capture-adapter step durations, in seconds:

| Run | Engine witness WebGPU | Anatomy slice WebGPU |
|---|---:|---:|
| [52960226870](https://github.com/wvsever/IceCrisis/actions/runs/52960226870) | 92 | 75 |
| [53098563864](https://github.com/wvsever/IceCrisis/actions/runs/53098563864) | 148 | 107 |

Not a matched comparison: runner contention, build and capture parameters may differ. The later run reports the same checkout and Frost DEV revision `e2b7ec1689c2fe05ddf0c4c14af29b432ba9a34bcf201d95e37883db7dc19de9`, model SHA-256 `493f6f32ec488970f829a7ca326e3072f96830895c18e130dc12a90ecbc556ad`.

| Later-run case | Game startup ms | Browser startup ms | Screenshot phase ms |
|---|---:|---:|---:|
| [Engine witness, fresh context 1](https://github.com/wvsever/IceCrisis/actions/runs/53098563864/job/164426205244) | 45833 | 223 | 1876 |
| Engine witness, fresh context 2 | 42711 | 133 | 1889 |
| [Anatomical left](https://github.com/wvsever/IceCrisis/actions/runs/53098563864/job/164426205266) | 29407 | 174 | 673 |
| Anatomical face | 28920 | 102 | 723 |
| Gameplay steady | 28541 | 107 | 694 |

Game startup comprises more than GPU initialization; it is not adapter time, GPU frame time or time to stable frame. Both reported jobs passed. Sampled capture-command descendant RSS sum peaked at 3,011,055,616 and 3,046,268,928 bytes respectively; the sum double-counts shared pages and is not unique RAM or VRAM. Original evidence artifacts are 18384793373 and 18385143692. Originals have not been opened or visually compared in this increment. No measured hardware speedup or measured candidate speedup is claimed.

The existing Arctic Leap first-frame startup recorder distinguishes mirror preparation, scene compilation, compile fence, scene submission/fence and presentation submission/fence. Use it before changing fences or guessing which TSL/scene phase dominates. Its first-frame validation and device-loss guards must remain intact. Do not equate browser queue fences with GPU timestamp execution. The software-WebGPU jobs do not represent physical desktop GPU throughput.

## First increment

`prepare.ts` currently decodes unique textures in parallel, uploads them one at a time, then compiles all (including temporarily hidden/culled objects). The old upload loop incurred a zero-delay timer after *every* texture, even one without an image. Reuse the engine's existing `breathe()` time-budgeted MessageChannel yield rather than adding a scheduler or caching immutable resources globally. It retains cooperative responsiveness while avoiding per-texture timer clamping, especially in background tabs. It neither skips valid uploads nor changes the material/pipeline setup. The timer-removal mechanism is established by code inspection; the latency improvement is not yet measured. Tests verify deduplicated uploads, no wait on absent images, yielding before further work, compile ordering and state restoration on both synchronous and asynchronous failure.

## Reproduce

Use the exact base and PR-head revisions in two clean worktrees, identical pinned dependencies and models, and the same browser build, backend, device, viewport, seed, camera and lighting. Build both before timing. Use the existing scripts, not a second capture framework:

```sh
cd arctic-engine
npm ci
npm run types
npm test -- tests/gpu/prepare.test.ts
```

For each affected game (Ice Race, Last Bear Standing, Arctic Rescue), install its locked dependencies and run `npm run build`, `npm test` and the existing short game start/browser test (`npm run test:browser`). Preserve the normal checks. Use both actual backends for correctness where available, with explicit WebGPU for performance comparisons.

For Ice Race's matched ABAB comparison from its directory (both roots have their own dist):

```sh
node e2e/speed.mjs perf-04.json --backend=webgpu --course=pack-ice \
  --root=/path/to/base/games/ice-race --root=/path/to/candidate/games/ice-race \
  --frames=240 --warm=60 --repeat=2 --fixed-ratio
```

Use a separate run with `--gpu` on a physical GPU. Keep the same full-resolution conditions and avoid effect-off flags. Record firstPicture, complete, CPU submission, GPU timestamp work/span when available, whole-frame distributions, backend, adapter, draw/triangle counts and exact build hashes. For the other games use the existing browser tests and fixed view catalogue `docs/programme/baselines/views.json`; retain original PNGs from both revisions in project files (not Git), compare same case/seed/resolution and note any differences. No screenshot comparison or build/test result has yet been obtained for this PR: connector source writes are available, but this execution environment cannot clone the repository or install its pinned dependencies.

## Next bounded increments (not implemented)

- Instrument adapter/device/renderer initialization separately from asset decode/upload, scene construction and first valid rendered frame. Reuse existing timing classes and AE-10 witness; no new blocking synchronization. Report stable frame only against an explicit readiness contract, not an arbitrary timeout.
- With PERF-03, measure fresh context versus multiple camera perspectives in one healthy session; never reuse across incompatible models, lighting/pipeline variants, or lost devices. Do not share a GPUDevice globally between games or contexts.
- Profile actual TSL pipeline creation, fur/ocean/shadow/picture passes and resource allocations; use existing compute accounting and frame diagnostics. Optimize only measured costs; do not remove effects or change photographic resolution.
- Coordinate asset and model cache ownership with AE-09 and PERF-02; compare cold versus warm inputs without confusing browser caches with device-owned GPU resources.
- Report unsupported GPU timing and actual allocation coverage honestly. RSS is not VRAM; queue completion wall time is not GPU execution. Physical-device benchmarks remain separate.

## Arctic Leap startup profile (following #1075)

The shared renderer telemetry in [#1075](https://github.com/wvsever/IceCrisis/pull/1075) does not cover Arctic Leap's specialized session and recovery implementation. Arctic Leap already records seven first-presentation timings in NodeStats, but the capture performance log previously discarded them. This increment records debug-session checkpoints from startGame entry through the qualified first presentation and backend check; reports the existing seven finer presentation timings separately. It does not add GPU fences or modify the scene, camera, textures, shader graphs or synchronization.

Read `startupProfile` from `capture-performance.json` or the `[vpt-performance]` line in a regular visual capture run. `game.checkpoints` describes sequential elapsed wall time including asset loading, remaining backdrop/module wait, renderer admission, environment construction/validation, first frame and any successful fallback's failed native attempt and rollback. `firstPresentation.phasesMs` describes mirror preparation, scene compilation, compile fence, scene submission/fence, presentation submission/fence. The latter is nested in the game checkpoint; do not sum them. Neither implies exclusive GPU execution. A missing profile is null; startup failures before the debug view is published may have only the existing outer capture timings. Admission is not yet split into adapter/device durations in this specialized game path. Neither profile measures steady-state FPS or stable-frame latency.

For reproducible comparison, retain the exact checkout, model identity, camera, lighting, quality, resolution, backend and software/hardware context. Run the existing visual capture protocol, compare phase observations across repeated matched captures, and use the physical-GPU speed script for hardware performance. No new capture workflow or timing threshold is introduced. Unit tests cover checkpoint arithmetic and snapshot isolation; local build/test and actual capture verification remain outstanding.

## Avoid hardware diagnostic allocation in the frame loop

Following merged [#1083](https://github.com/wvsever/IceCrisis/pull/1083), inspect the actual Arctic Leap runtime at `5ce4c6bd02cca8ffbcad34b0697154dd9b780f73`. `WebGPUGraphics.diagnostics` constructs a new nested snapshot, reads adapter info and copies/sorts device features on each call. Normal gameplay, NodePresentation liveness checks around GPU fences, and debug camera checks previously obtained that full snapshot merely to inspect the phase or backend. This is avoidable CPU allocation and sorting work on every affected frame, not shader execution.

Expose direct read-only `lifecyclePhase` and `activeBackend` getters for those checks. Retain the full diagnostic snapshot for evidence/debug consumers, and the same underlying ready/lost/disposed transitions and device ownership. No render scheduling, shaders, synchronization, resolution, quality or effect change. Recovery-scene admission remains unchanged. Regression tests use the public opener with a mocked renderer/device and count feature/adapter reads; they verify that repeated state checks do not request hardware diagnostics and that real lifecycle transitions are still reflected. No wall-clock speedup is inferred from this operation-count reduction.

Prior PR's exact-head [Arctic Leap structural QA](https://github.com/wvsever/IceCrisis/actions/runs/53106359368) and [Arctic Leap workflow](https://github.com/wvsever/IceCrisis/actions/runs/53104289643) report success. Those are evidence about the previous head, not this increment. The recent completed [REF games capture](https://github.com/wvsever/IceCrisis/actions/runs/53111036193) log does not contain `[vpt-performance]` phase reports; do not infer a compilation bottleneck from its duration. Continue gathering matched capture observations before changing first-frame compilation or fences. The current connector-only session cannot run this candidate's local tests, build, game or paired visual captures.

## Shared material and image-source preparation

Following [#1116](https://github.com/wvsever/IceCrisis/pull/1116), inspect main `18c4c2ade84ad663cfaf98bd99a2160e027cd8ca` and the shared GPU preparation path. No open PR was returned at inspection. The previous preparation change deduplicated Texture objects, but still inspected the same material for every mesh reference and requested decode for each HTML-backed texture variant even when those variants shared the identical image. Scope the deduplication to a single prepare call: scan each Material once, collect each distinct Texture, and request decoding once per actual HTMLImageElement identity. Keep the existing parallel decode, failure handling, cooperative uploads, texture order, compile and visibility restoration. Distinct image elements are not merged, and every texture variant still goes through initTexture. Three retains all responsibility for GPU texture caching, version invalidation and resource ownership. No global decoded-image or GPU resource cache is introduced.

Regression tests count material discovery and decode requests, preserve separate uploads for cloned textures with different settings, verify decode-before-upload, separate image identities and retries across invocations (including a rejected decode). This is an operation-count improvement, not evidence that the browser previously performed multiple physical decodes or that GPU memory has decreased. Affected shared preparation users are Ice Race, Last Bear Standing and Arctic Rescue. Use the existing exact-head checks and matched full-quality startup benchmarks described above. Candidate builds, tests, game starts and matched captures are not yet executed in this connector-only session. No change to renderer policy, shader features, resolution, effects or production assets.
