# Rendering strategy — Three.js and WebGPU

Status: owner-approved retention of Three.js and high-fidelity graphics direction, 28 December 2026. WebGPU implementation and compatibility policy require qualification; no performance or artistic acceptance is claimed. This is the detailed technical specification indexed by [architecture](architecture.md), [roadmap](roadmap.md), [visual polish](visual-polish.md), [agent instructions](../AGENTS.md) and [project README](../README.md). Keep these index entries concise; update this document rather than replicate its requirements.

## Architecture and visual ambition

Use a single Three.js-based presentation architecture with WebGPU as the primary development target. Aim for cinematic independent-PC-game graphics at actual gameplay camera distances. Do not migrate to Babylon.js or maintain two independent rendering engines. Prefer Three.js WebGPURenderer and shared TSL node materials (WGSL/GLSL generation) after verifying compatibility with the pinned version; use specialized WGSL/compute only where needed. Existing Three.js WebGLRenderer and GLSL shader modifications are the current implementation, not evidence that the new renderer works. Port them incrementally; automatic fallback does not translate arbitrary existing shaders or make compute features available in WebGL 2.

Preserve engine-independent fixed-step simulation, seeded courses, input, event contracts, camera intent, HUD/audio, canonical assets, session state and acceptance rules. Keep backend-specific resource ownership and optional effects behind narrow interfaces. Never fork gameplay or change authoritative collision to match cosmetic effects. Quality presets are independent of graphics API.

## Compatibility and deployment

Prefer WebGPU on qualified modern desktop systems, in particular Windows 11 with current Edge/Chrome. WebGL 2 is a compatibility and transition fallback, not a second feature-development target. Where practical, use the built-in WebGL backend of WebGPURenderer and shared TSL rather than a parallel bespoke renderer. Retain the current working WebGL 2 path during migration; do not remove its existing support contract until owner review of actual supported client inventory, hardware/driver tests, CI feasibility and fallback cost. No requirement for visual parity of optional WebGPU-only features, but preserve gameplay correctness and readability on any supported fallback. If no backend qualifies, display an actionable unsupported-device message.

Examples of potential fallback clients: older Safari/macOS combinations, Linux GPU/driver combinations without stable WebGPU support, older or blocked GPU adapters and restricted browsers; software CI may also need a fallback. These are illustrative, not a certified support matrix. An integrated GPU is not inherently incompatible with WebGPU. Detect secure context, adapter/device availability, required features/limits and initialization success; do not select by browser name alone. Distinguish unsupported devices, transient device loss and software rendering. Test recovery, disposal and fallback without corrupting gameplay state.

Keystone serves the standalone static game over the VPN; the client renders on its GPU. WebGPU requires a secure context (normally HTTPS); VPN alone is insufficient. Verify trusted HTTPS, CSP, local bundled assets and no external runtime requests. Factory and mandatory CI remain executable on GitHub Free CPU runners; no paid/dedicated GPU runners, server rendering or remote GPU services. No hardware fingerprint collection.

Technical references (reviewed 28 December 2026): [Three.js WebGPURenderer manual](https://threejs.org/manual/pages/webgpurenderer), [WebGPU implementation status](https://github.com/gpuweb/gpuweb/wiki/implementation-status), [MDN WebGPU secure-context requirements](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API).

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
5. Enable WebGPU by default on qualified devices only after reviewed correctness, visual quality, security and performance evidence. Document actual supported client matrix and fallback behavior. Reassess whether long-term WebGL 2 support is needed with owner approval; do not let fallback requirements block WebGPU-exclusive cosmetic advances. Keep M4/M5 gates and Factory production authority stop unchanged.

No runtime changes or acceptance are established by this specification alone.
