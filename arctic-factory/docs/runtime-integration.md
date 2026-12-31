# Shared WebGPU runtime integration

Follow the root [mandatory WebGPU-first policy](../../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games) and [rendering strategy](../../games/arctic-leap/docs/rendering-strategy.md). No new WebGLRenderer, ShaderMaterial, RawShaderMaterial or onBeforeCompile implementation without explicit bounded owner exception.

AF-INT defines shared data-only loader and material interfaces, compatible with pinned Three.js versions across games. WebGPURenderer and TSL handle PBR, environment lighting, ocean reflection/refraction, atmosphere, shadowing and dynamic effects; Factory emits offline assets and parameter recipes. Qualify actual supported shader features, limits, compression and LOD support; do not assume GLB or KTX2 compatibility. WebGL 2 only as documented compatibility fallback, preserving readability and gameplay, not visual parity for every optional effect.

Build adapter resolves explicit authorized immutable stage and dependency closure, verifies hashes, emits a local static package, rejects DEV/TST in release, never fetches live geography or reference images. Browser loads only bundled assets, records actual selected revision and backend, awaits asset/pipeline/frame readiness and reports errors. Avoid importing factory code or other games' state. Verify disposal, memory reuse, device loss and fallback, and unchanged game simulation/collision/networking.

First integrate isolated test scene with fixed cameras before individual game integration PRs. For each game, separately verify placement, scale, camera readability, transitions, deterministic replay and performance on the actual backend. All games use WebGPURenderer; only the WebGL 2 path of Arctic Leap is still legacy. Explicit WebGPU qualification fails if native WebGPU does not render.

## Games on foot

[Last Bear Standing and Arctic Rescue](../../games/common/docs/photographic-visuals.md) are two more consumers. Special to them:

- Ice that bears stand on has outlines made by the server at run time. The Factory gives surfaces, displacement, ridge and edge kits that follow any convex outline, not finished floes.
- Scenery ice near the arena must not look as if a bear could stand on it.
- The camera is two to eight metres from snow, ice and fur, much closer than in Ice Race. Surfaces need detail for that distance.
- The seconds of light in a match change, so light recipes have to blend from one to the next.

Factory runtime parts that games need (materials, light, shadows, level of detail) go to the [Arctic Engine](../../arctic-engine/docs/architecture.md), once; no copies in each game. The loader and package format stay here as the data contract, and the renderer here stays the viewer of the factory ([boundaries](../../docs/architecture/factories.md)).
