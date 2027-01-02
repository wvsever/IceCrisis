# Architecture and ownership

## Offline to runtime boundary

Authorized source receipts → normalized terrain/material input → deterministic Blender producer → editable masters and inspection renders → validated GLB/textures/scene descriptor and LODs → isolated DEV/TST package → independent qualification → owner-authorized PRD → game-specific build adapter.

Each stage consumes immutable dependency IDs, revisions and hashes. The producer emits a staging directory outside tracked approved assets, not direct production writes. Tooling must run without a game server, GPU service or external AI API. Version toolchain, seeds, algorithms, coordinate transformations and export options.

## Component interfaces

| Component | Owner | Output |
| --- | --- | --- |
| Source ingestion | AF-DATA | Licensed source receipt and normalized elevation/material inputs |
| Schema and registry | AF-ARCH | Versioned descriptor, dependency graph, stage resolver contract |
| Terrain and geology | AF-PROD | Meter-scale terrain, mesh masters, masks, boundary anchors |
| Materials | AF-MAT | PBR maps and material recipes |
| Scene assembly | AF-COMP | Deterministic placements, cameras, lighting profiles |
| Derivatives | AF-LOD | Validated optimized GLB, textures and LOD metadata |
| Build integration | AF-INT | Verified stage-selected static package per game |
| CI | AF-CI | Exact-head receipts and bounded capture jobs |
| Acceptance | AF-QA | Independent defect and qualification records |
| Profiling | AF-PERF | Measured time, memory, size and performance reports |

Game code consumes data only. Shared runtime adapters must remain independent of authoritative simulation, multiplayer networking and specific game state. Terrain bounds and anchors may inform game-owned collision placement, but runtime visuals are never the authoritative collision surface without a separate game contract. Keep offline tools out of browser bundles.

Use root WebGPU-first policy and [Arctic Leap rendering strategy](../../games/arctic-leap/docs/rendering-strategy.md). Dynamic ocean, atmosphere, weather, particles and camera execution belong to the [Arctic Engine](../../arctic-engine/docs/architecture.md); Factory may supply parameters, textures and fixed reference cameras. Do not build a parallel WebGL feature renderer.

## Coordinate contract

Meters, glTF right-handed Y-up runtime coordinates; document Blender Z-up to glTF conversion and geographic CRS/datum/geoid, tile origin and vertical offset. Store geographic coordinates in provenance, use a local origin for runtime precision. Tile borders, normal continuity and shared anchors are validated; no implicit per-game rescaling. Scene transforms and dependency ordering are deterministic.

## Declarative structures (implementation direction)

[Structure definitions](structure-definitions.md) supply validated per-design parameters and deterministic variants to existing Python Kit/Part/family producers. Shared components own geometry algorithms; YAML owns design data. Reuse the existing catalogue, materials, cache, exports and scene composer; no additional runtime parser or parallel factory. See the [implementation programme](structure-definitions-programme.md).
