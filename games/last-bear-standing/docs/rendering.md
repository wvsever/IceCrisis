# Rendering and assets

Follow [root WebGPU-first policy](../../../AGENTS.md) and [Arctic Leap strategy](../../arctic-leap/docs/rendering-strategy.md). One Three.js WebGPURenderer/TSL presentation architecture. Native WebGPU attempted automatically in secure contexts; WebGL 2 only qualified compatibility backend. Explicit forced WebGPU tests fail on fallback. Classify software/hardware adapter and actual initialized backend, verify real frames, shader readiness, disposal and device-loss recovery; render loss must not alter authoritative match state. Reconnect and present current snapshot.

Visual priorities: readable floe boundaries and safe landings; natural polar bear silhouettes and locomotion, sea ice translucency and cracks, ocean waves and foam, snow, Arctic sky/weather, coherent shadows and reflections. Server topology is the source of visible solid ice; warning color/texture, motion and sound synchronized to authoritative event ticks. Fancy fractures, snow, spray, fur and waves are presentation only. Stable quality degradation must retain silhouettes, collision boundaries, warnings and player identity. Avoid extravagant effects that conceal hazards. Reuse qualified AR/WG components only after their integration/evidence, not merely planned capabilities.

Approved assets: use [owner-approved model register](../../arctic-leap/docs/owner-approved-models.md) and shared Arctic Factory outputs only within authorization. Record source path, commit, asset digest, approval and runtime LOD; never copy candidate Frost binaries, alter approved models or claim new photorealistic acceptance. Optional review-only candidate tests require explicit approved development lane and no release. Use consistent neutral inspection lighting; visual quality profiles separate from backend.

Capture deterministic cases: lobby, initial arena, threatened floe, fracture, ice edge jump/landing, swimming, snow escalation, spectator, final elimination, fallback and recovery. Manifest includes exact head, build/ruleset/seed/tick, actual backend, adapter class, camera, quality settings, exact model revision, original PNG SHA-256. Software captures are functional/visual regression evidence only. Physical hardware qualification is separate, with budgets set after representative measurements; no paid CI GPU.

## As implemented
`WebGPURenderer` from Ice Race, TSL materials in `games/common/view`, models read unchanged from Arctic Leap. What lies around the arena (fjord, glacier, icebergs, drift ice) is made in code in [`src/view`](../src/view/README.md), partly from the mountains and ice of Ice Race; the prerendered pictures of Arctic Leap are not used, as their light belongs to another sun. Cracks, shapes and sinking follow the ticks of the server. The pictures of the browser check come with `record.json`. Not there yet: reflections, quality settings by hand, neutral inspection light, and the full list of capture cases above.

Models as read at build time (SHA-256):

- `polar-bear-cub.glb` d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a
- `iceberg.glb` 1762917cac509e6176b67d5bc54b76fc8959c471c034cdbfdf903b7118d278e0
- `arctic-fish.glb` 41d83920da183074a540d5ffd44fce6d8c1afbad4029aba946800c132aced729
