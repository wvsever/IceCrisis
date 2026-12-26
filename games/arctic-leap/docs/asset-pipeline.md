# 3D asset pipeline and acceptance

## Directory lifecycle
New work is submitted under ../candidates/; final assets under ../assets/ require independent review. Use ../references/ for legally reusable reference material and ../validation/ for review evidence. Do not mix 3D files with the existing canonical 2D sheets.

## Proposed formats
- Editable source: Blender .blend or another documented interchange/source format, with external textures and provenance retained.
- Runtime master: glTF 2.0 binary GLB, self-contained where possible. Use named nodes, skins, materials and animation clips. Use standard PBR materials.
- Textures: authored masters PNG; runtime compression (e.g. KTX2) only after decoder compatibility and visual review. Geometry compression is optional, not a requirement for initial acceptance.
- Provide LODs when profiling warrants them; preserve character proportions and rig compatibility.
- Every asset delivery records author/source, license, tool/export version, units, axis conventions, bounding box, triangle count, texture dimensions, clip names/durations, SHA-256 and exact Git revision. No unlicensed models or textures.

## Review gates
1. Validate real GLB container, glTF schema, referenced buffers, materials, nodes, skins, finite geometry, animations, bounds and texture decode. Reject corrupt or missing references and empty placeholder content.
2. Independently inspect turntables and action previews, including paw contact, deformation, silhouette, fur/ice appearance and visual continuity.
3. Test the actual exported asset in the target renderer: loading, shadows, animation playback, frame time, memory, collision alignment and visual quality.
4. Record evidence at the exact candidate revision. Independent approval is required before promotion; structural validity is not visual or runtime acceptance.

## Initial asset inventory
- characters/polar-bear-cub.glb — rig and core clips.
- wildlife/arctic-fish.glb — swim/leap motion.
- environment/ice-floe-a.glb and ice-floe-b.glb — visual geometry plus collision metadata.
- environment/iceberg.glb — distant scenery.
- textures/ — approved PBR maps; effects/ — splash/foam assets; audio/ — approved ambience and effects.
All named files are planned, not present. No binary placeholders.

## CI
The existing 2D Artwork QA remains unchanged. Add a separate, read-only exact-head 3D validation workflow in a later PR; use the repository's verified binary publication process where applicable. No automatic promotion. CI generates review artifacts rather than silently replacing masters.
