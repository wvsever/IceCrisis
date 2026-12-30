# GPU-10 physical-device qualification procedure

Refs #345, #265, #338 and [rendering strategy](rendering-strategy.md). This is a procedure, not a result or approval.

## Build and environment

1. Select the successful exact-head Arctic Leap game QA run, download its static build and browser evidence artifact, retain the run URL, commit, lockfile SHA-256 and schema-2 build inventory. Verify every extracted dist file against its SHA-256 and size; reject missing, extra or changed files. Record owner-approved model hashes and revisions separately from accepted Factory receipts; this build inventory cannot attest actual loaded assets or an accepted closure.
2. Serve the unchanged build on a trusted HTTPS origin with the production-equivalent CSP and local assets. Record URL/origin and secure-context status. No remote asset requests, draft deployment or production authority exceptions.
3. On representative Windows 11 laptops, use current Edge and Chrome on at least one integrated and one discrete GPU configuration. Record the actual OS/browser/driver versions, GPU in use, power source/mode, display resolution, viewport/DPR, quality, selected backend and adapter/device feature limits where available. Hardware information stays in deliberate private QA evidence, not production telemetry. Do not infer actual adapter selection from GPU preference or browser brand.

## Comparable gameplay

Use the same exact build, model bytes, seed 20261227, camera/aim settings, viewport, input settings, quality and replay conditions for each backend. Start at low quality, then repeat with medium/high. Record requested and actually initialized backend separately; verify successful WebGPU device and pipelines using GPU-01/GPU-09 diagnostics when available. WebGL fallback or canvas context observation alone is not WebGPU qualification.

Cover approach/walk, crouch/charge, launch, catch and miss, landing, deliberate missed landing, swim, climb and restart. Capture the state and event sequence at simulation ticks, alongside gameplay video and screenshots. The fixed-tick replay fixtures in `game/e2e/runtime-replay.spec.ts` cover walking/charging/launch, successful first-gap catch and exactly-once score, deliberate water entry/swimming/climbing, and restart on WebGL 2. Reuse `replay-harness.ts` with an explicit expected backend and a supported gameplay selector when integrated. Require actual canvas context and renderer diagnostics to match, then compare identical controls and complete state traces using `compareReplays` from `replay-contract.ts`. This is a context-identity gate, not a WebGPU device or pipeline receipt. Adaptive Bot playback is only a functional crossing witness. Synthetic fixed frame time is not a performance benchmark. Compare authoritative positions, modes, events, catches, score and outcomes independently of cosmetics. Report missing states or unsupported operations, not invented samples.

## Performance and lifecycle

Record repeat count, warm-up, sampling window and capture overhead. Collect active frame p50/p95/p99 and samples, render CPU elapsed (not whole CPU), completed GPU queries when supported, per-pass draws/triangles, measured loading and transfer bytes, geometry and texture inventory and resource estimates with their assumptions. Keep unmeasured/unsupported values explicit; do not use CI software timings as physical hardware results. Repeat start/exit/restart and verify one canvas, input/audio cleanup, resource counts when exposed and no stale session state. Exercise supported loss/recovery fixtures; distinguish artificial loss from a naturally observed driver failure.

Record failed initialization, fallback, missing measurements, browser errors and external requests. Review matched video at gameplay camera distance for character, ocean, snow, ice, lighting, cues and contacts. Maintain separate functional, security, physical-performance and independent artistic review dispositions. No numerical hardware budget before representative measured hardware review; no release approval or Factory promotion from this procedure.

## Current limitations

At this increment, gameplay still uses WebGLRenderer; exact-tick WebGL 2 replays and WebGL context loss/repeated session witnesses are implemented. GPU-01 through GPU-09 gameplay integration, WebGPU device loss on the playable game, cross-backend replay, actual loaded asset identity, GPU resource and physical hardware qualification remain open. Schema-2 CI evidence binds static build bytes and observes the game canvas context; it cannot establish a real physical GPU, WebGPU device/pipeline execution, cross-backend equivalence or artistic acceptance.

## Runtime asset and context witness

The existing lifecycle test captures the response bodies of all five canonical GLBs and all five geometry derivatives at each of three ordinary playable startups, with HTTP caching disabled for this functional fixture. The report requires exact path, HTTP status, byte count and SHA-256 agreement with the same static build inventory. Missing, duplicate, unexpected, unreadable or changed assets fail qualification. Successful startup plus matching delivered bytes is stronger than bundle presence, but does not prove individual decoded meshes reached the GPU, accepted Factory closure or production asset approval. Each exited WebGL context must become lost and each replacement must be a distinct live context. This is not a measurement of resource bytes, per-resource release, garbage collection, caching speed or WebGPU device disposal.

## Comparing two recorded gameplay backends

Once the strict playable WebGPU selector is merged, collect separate schema-2 catch and recovery replay receipts for both actual backends, using identical fixture tapes and settings on the same build. From `game/`, run `node e2e/replay-evidence.mjs catch webgl-catch.json webgpu-catch.json` and `node e2e/replay-evidence.mjs recovery webgl-recovery.json webgpu-recovery.json`. The comparator rejects missing or fallback contexts, mismatched exact-build inventories, environment differences, incomplete ticks, divergent input/state/event traces and incomplete scenario outcomes or restart. Preserve the resulting JSON, original receipts, their CI run references and SHA-256 values. A successful comparison establishes recorded trace consistency only: the CLI cannot authenticate supplied receipts, verify device/pipeline execution, assess visual parity or establish physical performance. GPU-09 domain receipts remain a separate requirement.

The runs that make these receipts on both software backends, and compare them, are in [game/qualification](../game/qualification/README.md). They were first completed on 30 December 2026; see increment 4 of the [review](wg10-development-default-review.md).

## Matched visual checkpoints

The existing fixed-tick catch and recovery replays also plan a deterministic visual capture schedule from the authoritative simulation. Each checkpoint is captured on the real gameplay page at exactly its assigned tick (spawn, charge, launch, airborne, catch/landing or splash/swim/climb/recovery), with unchanged state and aim before and after the PNG capture. Multiple labels at one tick share the frame. The default lighting is explicitly fixed to daylight; the debug timing panel alone is hidden. Each replay report lists capture labels, tick, event types, PNG SHA-256, byte count, dimensions, actual aim, renderer diagnostics and viewport/DPR. Preserve the PNG attachments with the exact-build receipt. This is a reviewable baseline, not a pixel-equivalence threshold, camera-transform attestation, physical benchmark or independent artistic acceptance. Repeat using the same tape, camera settings, lighting, viewport and actual backend once the playable WebGPU selector is merged.

## First paired playable software replay

GPU-01 #401 merged the explicit experimental `?debug&backend=webgpu` daylight gameplay path; default remains WebGL 2. `game/gpu-ci/gpu10-playable-parity.spec.mjs` exercises both actual game backends in separate browser processes under the same SwiftShader WebGPU CI lane flags. The shared fixed-tick driver waits for each native submission to complete before advancing, verifies the actual gameplay canvas and renderer, and compares an 80-tick walking/charging/launch/catch-attempt/landing-or-splash tape, reset and exit. It retains matched screenshots at ticks 0, 18, 19 and 80 and exact-build evidence. This first bounded pairing is not the full successful catch/recovery replay, hardware qualification, full rendering feature parity or artistic acceptance; only a passing exact-head run supports this limited claim. No extra CI workflow or physical timing interpretation is introduced.

## Software browser screenshot evidence

Use [VPT-01](visual-playtesting.md) for repeatable CI capture and visual defect feedback. Its software-rendered WebGPU and WebGL 2 images supplement, but never replace, the physical-device procedure above. Match model, seed, tick, camera and profile when comparing images; preserve separate renderer identity, functional, visual and hardware performance dispositions.
