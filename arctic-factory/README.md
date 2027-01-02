# Arctic Factory

Shared environmental asset development and qualification for [Arctic Leap](../games/arctic-leap/README.md), [Ice Race](../games/ice-race/README.md), [Last Ice](../games/last-ice/README.md), [Last Bear Standing](../games/last-bear-standing/README.md) and [Arctic Rescue](../games/arctic-rescue/README.md). Separate from the [3D Factory](../3d-factory/README.md), which makes characters and keeps its own inventory, approvals and authority. [Who makes what](../docs/architecture/factories.md).

**Status:** development pipeline (milestones M1 to M4, DEV only). Contracts, lifecycle guards, producers, scene composition and an isolated WebGPU runtime exist and build the first reference fjord from original synthetic terrain, and a second scene with generated houses, ships, drilling platforms and harbour scenery. One result is in a game: the owner allowed [five pictures of the fjord](../games/arctic-leap/docs/owner-approved-models.md#pictures-of-the-distant-land) as the distant land of Arctic Leap. No surveyed data, registered assets or production authority exists, no other game has it in an ordinary build, and nothing has been independently accepted. Evidence so far comes from a software WebGPU adapter, not from physical graphics hardware. No production publication or release use is authorized by merging these files.

**Direction of the owner, 31 December 2026:** all games are in development, no release is planned, and the games should make full use of the Factory for photographic visuals. DEV content may therefore be used in development builds of every 3D game. The two games on foot do so since step V0, and Bear Left Rally uses `AF-LANDSCAPE-002` in its development build; see [use in development builds](docs/lifecycle.md#use-in-development-builds-of-the-games).

**Owner direction, 1 January 2027:** all required offline production and photographic reference rendering must execute headlessly on CPU-only Linux inside Claude Code Cloud, without a dedicated GPU or paid external service. CPU-backed software WebGPU is supported and encouraged for suitable production and preview operations, in addition to Cycles CPU reference rendering. Improve the existing pipeline through measured open-source reuse and faster autonomous iteration; interactive runtime rendering remains WebGPU-first. See the [CPU-first improvement programme](docs/cpu-cloud-improvement.md).

## Start here

- On a new Linux machine: `arctic-factory/setup_cloud.sh`, then [build a landscape](scenes/README.md#commands)
- [Agent instructions](AGENTS.md)
- [Factory plan](docs/arctic-factory.md)
- [Architecture](docs/architecture.md)
- [Declarative structure definitions](docs/structure-definitions.md) and [implementation programme](docs/structure-definitions-programme.md)
- [Catalogue](docs/catalogue.md)
- [Source data and licensing](docs/source-data.md)
- [Asset and scene contracts](docs/asset-contract.md)
- [Production pipeline](docs/production.md)
- [Lifecycle and authority](docs/lifecycle.md)
- [Cinematic art direction](docs/art-direction.md)
- [WebGPU integration](docs/runtime-integration.md)
- [CI and performance](docs/ci-performance.md)
- [Visual qualification](docs/acceptance.md)
- [First reference landscape](docs/greenland-fjord.md)
- [Implementation roadmap and agent assignments](docs/roadmap.md)
- [Workstream briefs](workstreams/README.md)

## Directory contract

The README files in the reserved directories document their boundaries; they are not evidence of implemented tools or assets.

| Directory | Purpose |
| --- | --- |
| docs/ | Specifications and acceptance requirements |
| workstreams/ | Scoped parallel workstream briefs |
| contracts/ | Machine-readable schemas, validators, stage guards and fixtures |
| definitions/ | What structures look like, in YAML: [how to use it](definitions/README.md) |
| sources/ | Dataset provenance receipts, not bulk third-party data |
| producer/ | Offline Blender and terrain tooling |
| development/ | Isolated immutable DEV and TST revisions |
| assets/ | Approved PRD revisions only; empty until authorized |
| scenes/ | Scene composition definitions |
| runtime/ | Shared portable runtime import contracts and adapters |
| preview/ | Local-only game builds that show Factory content for review |
| tests/ | Positive and negative fixtures |
| evidence/ | Evidence indices and review receipts, not bulk artifact copies |

Follow root [WebGPU policy](../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games) and lossless transfer rules. All plans are normative development requirements; implementation claims require exact-revision evidence.
