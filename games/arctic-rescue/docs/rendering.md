# Rendering and asset strategy

Follow [mandatory root WebGPU-first policy](../../../AGENTS.md) and [Arctic Leap rendering strategy](../../arctic-leap/docs/rendering-strategy.md). One WebGPURenderer and shared TSL node materials. Attempt actual WebGPU automatically on admitted secure-context devices; qualified WebGL 2 compatibility only. Forced WebGPU qualification fails on fallback. Verify frames, adapter/software classification, pipelines, disposal and device-loss recovery; render loss must not alter mission state, rejoin from authoritative snapshot. No new legacy shaders or competing engines.

Visual priorities: natural adult bear/cub appearance and locomotion, readable terrain and rescue targets, sea ice translucency/cracks, snow, Arctic ocean, weather, lighting and clear interaction cues. Use qualified AR/WG components only after merged evidence. Avoid excessive fog or particle effects that conceal mandatory route or hazard cues. Weather presentation cannot change server rules. Preserve cue parity on fallback and low quality, stable model LOD and player identification without unrealistic fur recoloring. Provide neutral inspection profiles separate from cinematic gameplay.

Asset provenance: consult [owner-approved models](../../arctic-leap/docs/owner-approved-models.md), [Arctic Factory](../../../arctic-factory/README.md) and source licensing. Adult models may be reused only within documented authorization; cub requires verified approved model/rig or a review-only placeholder clearly labelled during greybox. Do not scale an adult and claim cub anatomical correctness. Do not release unapproved cub, rescue props or candidate Frost revisions. Record source path/commit, model ID/digest, approval, LOD and any permitted development lane. Shared assets read unchanged rather than copying binaries.

Capture fixed cases: mission briefing, initial search, cub discovery, guide/escort, climbing assistance, fracture warning, swimming, shelter, whiteout cue readability, extraction, result, compatibility and device-loss recovery. Manifest records exact commit, mission digest, seed/tick, camera, actual backend, adapter class, quality profile, model revisions and original PNG SHA-256. Software captures are functional/visual regression evidence; independent physical GPU acceptance and measured budgets are separate. No paid GPU CI.

## As implemented
`WebGPURenderer` from Ice Race, TSL materials in `games/common/view`, models read unchanged from Arctic Leap. Cracks, shapes and sinking follow the ticks of the server. The pictures of the browser check come with `record.json`. Not there yet: reflections, quality settings by hand, neutral inspection light, and the full list of capture cases above.

Models as read at build time (SHA-256):

- `polar-bear-cub.glb` d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a
- `iceberg.glb` 1762917cac509e6176b67d5bc54b76fc8959c471c034cdbfdf903b7118d278e0
- `arctic-fish.glb` 41d83920da183074a540d5ffd44fce6d8c1afbad4029aba946800c132aced729
