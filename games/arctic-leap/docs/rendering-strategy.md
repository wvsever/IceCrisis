# Rendering strategy — Three.js and WebGPU

**Repository-wide owner direction (30 December 2026):** The [mandatory WebGPU-first policy](../../../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games) extends this technical direction to every 3D game in the repository. Native WebGPU is the required automatic default on qualified clients; WebGL 2 is compatibility-only. New rendering uses WebGPURenderer and TSL; legacy shader expansion requires an explicit owner-approved migration exception. Historical implementation notes below describe their respective increments, not current cross-game qualification.

Status: owner-approved retention of Three.js and high-fidelity graphics direction, 28 December 2026. WebGPU implementation and compatibility policy require qualification; no performance or artistic acceptance is claimed. This is the detailed technical specification indexed by [architecture](architecture.md), [roadmap](roadmap.md), [visual polish](visual-polish.md), [agent instructions](../AGENTS.md) and [project README](../README.md). Keep these index entries concise; update this document rather than replicate its requirements.

For current cross-game implementation, see the [PRG-01–16 navigation](../../../docs/programme/photorealistic-rendering.md) and [Arctic Engine architecture](../../../arctic-engine/docs/architecture.md). The [AR-14 integration programme](advanced-rendering-programme.md) retains the historical Arctic Leap requirements and evidence. The root development-first policy governs routine merges.

## Architecture and visual ambition

Use a single Three.js-based presentation architecture with WebGPU as the primary development target. Aim for cinematic independent-PC-game graphics at actual gameplay camera distances. Do not migrate to Babylon.js or maintain two independent rendering engines. Prefer Three.js WebGPURenderer and shared TSL node materials (WGSL/GLSL generation) after verifying compatibility with the pinned version; use specialized WGSL/compute only where needed. The original WebGLRenderer/GLSL implementation was migrated to a shared node scene using WebGPURenderer on both backends; `tests/legacy-shaders.test.ts` prevents GLSL from returning (GM-01). Use existing shared modules and preserve gameplay. Fallback does not make native compute available in WebGL 2.

Preserve engine-independent fixed-step simulation, seeded courses, input, event contracts, camera intent, HUD/audio, canonical assets, session state and acceptance rules. Keep backend-specific resource ownership and optional effects behind narrow interfaces. Never fork gameplay or change authoritative collision to match cosmetic effects. Quality presets are independent of graphics API.

## Compatibility and deployment

Prefer WebGPU on qualified modern desktop systems, in particular Windows 11 with current Edge/Chrome. WebGL 2 is a compatibility and transition fallback, not a second feature-development target. Where practical, use the built-in WebGL backend of WebGPURenderer and shared TSL rather than a parallel bespoke renderer. Retain the current working WebGL 2 path during migration; do not remove its existing support contract until owner review of actual supported client inventory, hardware/driver tests, CI feasibility and fallback cost. No requirement for visual parity of optional WebGPU-only features, but preserve gameplay correctness and readability on any supported fallback. If no backend qualifies, display an actionable unsupported-device message.

Examples of potential fallback clients: older Safari/macOS combinations, Linux GPU/driver combinations without stable WebGPU support, older or blocked GPU adapters and restricted browsers; software CI may also need a fallback. These are illustrative, not a certified support matrix. An integrated GPU is not inherently incompatible with WebGPU. Detect secure context, adapter/device availability, required features/limits and initialization success; do not select by browser name alone. Distinguish unsupported devices, transient device loss and software rendering. Test recovery, disposal and fallback without corrupting gameplay state.

Keystone serves the standalone static game over the VPN; the client renders on its GPU. WebGPU requires a secure context (normally HTTPS); VPN alone is insufficient. Verify trusted HTTPS, CSP, local bundled assets and no external runtime requests. Factory and mandatory CI remain executable on GitHub Free CPU runners; no paid/dedicated GPU runners, server rendering or remote GPU services. No hardware fingerprint collection.

Technical references (reviewed 28 December 2026): [Three.js WebGPURenderer manual](https://threejs.org/manual/pages/webgpurenderer), [WebGPU implementation status](https://github.com/gpuweb/gpuweb/wiki/implementation-status), [MDN WebGPU secure-context requirements](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API).

## Development, CI and physical-device validation

The development and execution environments have different responsibilities. Do not confuse an AI agent's development environment with the browser graphics backend or constrain the player's graphics quality to the CI runner's capabilities.

| Environment | Rendering strategy | Evidence and responsibility |
| --- | --- | --- |
| Claude or other development agents | No graphics adapter required for code work | Implement and review changes; use GitHub Actions for executable CI evidence |
| GitHub Free CPU runners | Software-rendered WebGL 2 for supported compatibility and gameplay tests; software WebGPU where demonstrably supported | Deterministic gameplay, browser lifecycle, shader/backend correctness within actual coverage, regression tests and reproducible captures |
| Blender Factory | CPU-compatible asset processing and rendering | Asset structure, editable masters, reproducible exports and offline visual diagnostics; not proof of game runtime quality |
| Physical player laptops | Hardware-accelerated WebGPU preferred; WebGL 2 fallback only where needed | Actual gameplay appearance, GPU capabilities, hardware performance, graphics quality and device recovery |
| Keystone | No rendering | Secure static application and asset hosting |

CI requirements:
- Keep renderer-independent simulation and unit tests mandatory. Run browser replay, collision/cue alignment, compatibility, CSP, loading and restart tests on the available software graphics backend; record the backend actually initialized rather than infer it from requested flags.
- Establish dedicated WebGPU browser tests on standard GitHub CPU runners using a supported software implementation where feasible. Verify the actual WebGPU adapter/device, WGSL/TSL compilation, pipeline creation, supported compute operations, resource cleanup and backend-specific effects. Distinguish this from merely running a WebGL fallback. Report unsupported features, initialization failures and skipped tests explicitly; a skipped or fallback test cannot count as WebGPU verification.
- Do not require advanced WebGPU effects to be reproduced in WebGL 2 solely for CI screenshots. Verify their contracts and supported software paths separately. Missing WebGPU runtime coverage remains an explicit qualification limitation until resolved with suitable evidence.
- Software-rendered screenshots and timings are useful for deterministic functional/visual regression diagnostics, but do not establish physical-GPU performance, production visual quality or artistic acceptance. Never infer laptop FPS or GPU resource budgets from CPU runner results.

Physical-device requirements:
- Qualify representative integrated and discrete laptop GPUs, prioritizing the actual Windows 11 Edge/Chrome deployment population; record browser, OS, graphics backend, adapter/driver information as appropriate for local evidence, feature limits, exact build/asset revisions and replay conditions. No production hardware fingerprint collection.
- Review actual WebGPU gameplay footage, frame-time distributions, available GPU timings, loading, resource consumption and device-loss/restart behavior. Compare against the supported fallback under equivalent conditions where relevant. Establish numerical performance targets only after representative measurements and review.
- Do not require paid GPU runners, cloud GPUs or local developer CI. Physical-laptop playtesting is a distinct acceptance activity, not a substitute for mandatory GitHub Actions CI. Keep development WebGPU-first; use CI-compatible abstractions and capability-gated effects without forking authoritative gameplay.

## Shared shader architecture

See [GPU-02 shared shader architecture](shader-architecture.md) for the legacy inventory, reusable TSL contracts and backend-specific shader qualification.

## Visual engineering priorities

| Scope | Intended improvement |
| --- | --- |
| VP-01 / VP-02 | Detailed directional fur, wetness, snow contact, natural deformation, skeletal blending and IK |
| VP-03 / VP-04 | Cinematic yet readable camera and organic deterministic courses |
| VP-05 / VP-06 | Ocean reflection/refraction, foam, wakes, submerged ice, snow detail and natural formations |
| VP-07 | Convincing fish animation and authoritative catch feedback |
| VP-08 | Coherent lighting, contact shadows, atmospheric depth, clouds and restrained post-processing |
| VP-09 | Accessible gameplay cues, HUD and synchronized audio |
| VP-10 | Backend qualification, shared performance budgets, GPU-driven optimization and comparative evidence |

Prefer shared node materials, bounded particle pools, instancing, culling, adaptive quality and measured LOD. Advanced compute, volumetric-style effects and expensive reflections are capability-gated cosmetic enhancements. Prioritize visible improvements over speculative infrastructure. Coordinate existing workstreams rather than duplicate claims. No new asset IDs, formats, authority or publication exceptions without existing reviewed contract processes.

## Delivery and acceptance

1. Reconcile current main and active PRs/claims; inventory legacy shader dependencies and exact asset contracts. Establish a reproducible physical-hardware baseline, capability detection and shared presentation interfaces.
2. Build a WebGPU vertical slice with the same bear, skeletal clips, ocean, moving ice, camera and deterministic game state. Test local permitted assets, contact, cues, animation and cleanup; retain working existing renderer.
3. Port materials and effects incrementally to shared TSL; qualify compute-only features and graceful degradation. Extend detailed art, atmosphere and GPU optimization through existing VP workstreams.
4. Compare exact-head browser builds under equivalent seed, controls, camera, viewport, quality and hardware. Verify identical authoritative outcomes, collision alignment, no external requests, resource disposal, restart and device/context-loss handling. Measure frame-time distributions, actual GPU timings where supported, draws/triangles, load/transfer and memory observations. Distinguish measured hardware from software CI, unsupported and estimated metrics. Preserve existing structural checks and do not invent numerical hardware targets before representative physical-hardware review.
5. Owner decision (29 December 2026): prefer WebGPU automatically in unreleased development builds on admitted devices. Release qualification still requires reviewed correctness, visual quality, security and performance evidence; development activation does not satisfy it. Document actual supported client matrix and fallback behavior. Reassess whether long-term WebGL 2 support is needed with owner approval; do not let fallback requirements block WebGPU-exclusive cosmetic advances. Keep M4/M5 gates and Factory production authority stop unchanged.

No runtime changes or acceptance are established by this specification alone.

## Historical implementation notes — GPU-01 shared renderer contract (first increment, Refs #338)

- `game/src/rendering/graphics.ts` defines the canvas, resize, render, diagnostics and disposal boundary. The current implementation owns only the WebGL 2 renderer; legacy shader, PMREM, reflection, LOD and statistics interfaces still explicitly use it. Keep GPU-02–10 changes out of the central lifecycle unless coordinated through GPU-01.
- Mirror and main passes retain their current ordering; scene modules own their resources. A backend implementation must not change simulation, camera intent or authoritative event order. Do not retain native resources outside their owning lifecycle. New materials and passes should expose explicit capability requirements and cleanup.
- `?debug&gpuProbe` performs a separate, opt-in asynchronous Three WebGPURenderer initialization on a temporary canvas and reports `window.arcticLeap.graphics()`. Only the actual WebGPU backend flag counts as initialization, not WebGL fallback. The probe never changes the independently selected gameplay backend. This probe does not establish a rendered WebGPU frame, adapter limits, physical GPU identity or qualification. No adapter information is sent to a server. 
- WebGL context loss pauses simulation and blocks resume/restart until a browser restore event; restore invalidates frame/size caches and leaves explicit resume to the player. The existing GPU timer can remain unavailable after loss; full recovery of all effect-specific resources requires browser evidence. Stop/dispose removes listeners and the canvas. WebGPU device-loss recovery and shared TSL scene construction remain open.
- Do not use the detached probe as the default selection mechanism; native game admission is separate. Independently validate WebGL 2 and actual WebGPU, recording unavailable coverage rather than counting a fallback as success.

## WG-01 automatic backend admission (Refs #505)

- `backend-selection.ts` owns the development preference `AUTOMATIC_WEBGPU_ENABLED` (true by owner decision, 29 December 2026). The normal auto request attempts native WebGPU on supported profiles and retains classified WebGL 2 admission fallback. This flag is not an acceptance receipt. Only `?debug&backend=webgpu` or `?debug&backend=webgl2` forces a backend; explicit WebGPU remains strict and never silently falls back.
- The admission policy prefers native WebGPU on supported light profiles and falls back to WebGL 2 on classified device-open failures, including insecure context, missing API, timeout, lost device, internal Three fallback or insufficient baseline limits. Existing bounded native initialization is reused. The admitted device must support the requested shadow-map dimension and four bind groups; timestamp queries are optional. These are baseline checks, not a complete domain-pass requirements inventory.
- The selected profile and quality remain unchanged. The actual scene backend is checked against the admission result, recorded on the game canvas (`data-backend`, `data-backend-requested`, `data-backend-reason`), and exposed in debug graphics diagnostics as `startup`. A successful detached probe does not alter selection.
- Keep release qualification open until GPU-10/WG-10 acceptance, full scene and first-frame bounded startup with safe rollback, complete required feature/limit inventory, and representative physical-device evidence. The owner has authorized the development default before those gates pass; do not infer production readiness. Admission fallback and bounded native environment rollback are implemented; first playable frame rollback remains outstanding. Device-loss reconstruction remains WG-02 scope. No production qualification or asset authority change.

### WG-01 bounded native environment startup (Refs #534)

The native environment bake is now a separate pre-play stage with a 30-second asynchronous deadline. Both queue completion and the validation-scope receipt are required; device loss, validation failure, constructor failure and timeout are classified. The deadline bounds the wait, not synchronous JavaScript or native GPU execution. Late completion cannot publish a scene. Automatic mode may retry the established WebGL 2 renderer only after successful disposal of a fully constructed rejected scene, loading fresh assets under the unchanged seed, quality and light profile. Explicit WebGPU never falls back. A partial constructor failure or unsuccessful disposal fails closed. This is not a complete first-frame startup transaction; partial constructor ownership, first playable frame qualification/rollback and exact integrated browser evidence remain open. The owner-approved development preference is enabled; release qualification remains open per #517.

## Owner direction, 31 December 2026

Everything is in development, no release is planned, and the target is a photographic picture with full use of WebGPU and the Arctic Factory ([root policy](../../../AGENTS.md#development-phase-and-photographic-target)). Compute-only features need no WebGL 2 twin; WebGL 2 stays playable with a simpler picture. Numbers for speed still come from measurements on real cards.
