# 3D asset pipeline and acceptance

## Directory lifecycle
Authoritative production candidates use ../candidates/; final assets under ../assets/ require independent review. Review-only development uses the isolated lane in [AGENTS.md](../AGENTS.md). For the polar bear, use the [DEV/TST/PRD lifecycle](polar-bear-lifecycle.md): ordinary component PRs in DEV, immutable non-authoritative TST nomination, and controlled PRD promotion. This does not alter canonical inventory or production authority. Use ../references/ for legally reusable reference material and ../validation/ for review evidence. Do not mix 3D files with the existing canonical 2D sheets.

## Canonical baseline formats and future options
- Editable source: Uncompressed editable Blender .blend for models, with textures bundled and provenance retained. Non-model masters follow the [non-model contract](nonmodel-contract.md).
- Runtime master: glTF 2.0 binary GLB, self-contained, with no external runtime URIs or unapproved extensions. Use named nodes, skins, materials and animation clips. Use standard PBR materials.
- Textures: authored masters PNG; runtime compression (e.g. KTX2) only after decoder compatibility and visual review. Geometry compression is optional, not a requirement for initial acceptance.
- Provide LODs when profiling warrants them; preserve character proportions and rig compatibility.
- Every asset delivery records author/source, license, tool/export version, units, axis conventions, bounding box, triangle count, texture dimensions, clip names/durations, SHA-256 and exact Git revision. No unlicensed models or textures.

## Review gates
1. Validate real GLB container, glTF schema, referenced buffers, materials, nodes, skins, finite geometry, animations, bounds and texture decode. Reject corrupt or missing references and empty placeholder content.
2. Independently inspect turntables and action previews, including paw contact, deformation, silhouette, fur/ice appearance and visual continuity.
3. Test the actual exported asset in the target renderer: loading, shadows, animation playback, frame time, memory, collision alignment and visual quality.
4. Record evidence at the exact candidate revision. Independent approval is required before promotion; structural validity is not visual or runtime acceptance.

## Canonical asset inventory
- characters/polar-bear-cub.glb — rig and core clips.
- wildlife/arctic-fish.glb — swim/leap motion.
- environment/ice-floe-a.glb to ice-floe-e.glb — visual geometry plus collision metadata.
- environment/iceberg.glb — distant scenery.
- textures/ — approved PBR maps; effects/ — splash/foam assets; audio/ — approved ambience and effects.
The authoritative [manifest](../../../3d-factory/manifest.json) defines all 16 required IDs, including HUD, and three optional ones, `ice-floe-c`, `ice-floe-d` and `ice-floe-e`. These are logical asset names; immutable candidate paths and revisions follow the applicable schema. Use the exact-head readiness inventory to determine actual presence and acceptance. No binary placeholders.

## CI
The existing 2D Artwork QA remains unchanged. Dedicated read-only exact-head Arctic Leap structural, visual, publication, acceptance, claims, distribution and readiness workflows exist. Use the supported 3D publication flow and verified binary transfer; see [agent instructions](../AGENTS.md). No automatic promotion. CI generates review artifacts rather than silently replacing masters.

## Scenery expansion
The [scenery plan](scenery.md) specifies proposed variant families for floes, icebergs, glacial backdrops, brash ice, materials, wildlife and effects. The manifest remains authoritative; a proposed variant is not a canonical requirement, production claim or accepted asset. Introduce new IDs, category contracts, placement metadata and validation only through separately reviewed changes. Require exact dependency closure, immutable revisions, rights-cleared editable masters, bounded optimization and independently verified runtime exports. Preserve canonical masters; do not publish procedural test geometry or placeholders as artwork.

Playable floe metadata must retain a tested collision footprint, waterline, top support height and scale; decorative assets require an explicit non-playable classification and placement constraints. Scenery review packages should bind the composition seed, profile, exact dependency revisions, camera and lighting, and provide both isolated asset evidence and integrated scene evidence. Respect the production stop and separate promotion authority in the agent instructions.
