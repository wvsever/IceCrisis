# Asset and scene descriptor contract

AF-ARCH owns implementation of versioned JSON schemas and validators under contracts/. This is a specification, not a deployed schema. Reject unknown schema versions and invalid or missing required fields, ambiguous paths, path traversal, external runtime URIs, cyclic dependencies and mismatched hashes.

## Required asset fields

- schemaVersion, assetId, category, revision, stage (DEV/TST/PRD), producerCommit and immutable configuration/seed/toolchain.
- Source receipts, licence/attribution, geographic transform when applicable, units, local origin, bounds, up axis and semantic anchors.
- Exact dependency assetId/revision/content SHA-256; resolved transitive closure and role.
- File inventory with role, relative path, bytes, SHA-256, media type; editable master, runtime GLB, PBR textures, LODs, inspection renders, validation reports as applicable.
- Geometry counts, material and texture identifiers, LOD geometric error and bounds, intended camera distances, tile edge contracts; measured build time/memory/storage with methodology.
- Stage receipt reference, defect record and acceptance limitations. Stage assignment is authority-controlled, not self-declared by descriptor.

Revision identity derives from a canonical serialized content descriptor excluding mutable stage receipts and revision itself; define exact sorting, encoding and hash rules with positive/negative vectors before implementation. Stages bind an immutable revision, not a mutable path or latest alias.

## Scene fields

sceneId/revision, coordinate origin, extent, ordered instances with exact asset/LOD references and transforms, placements, camera IDs/transforms/FOV, sun/sky/weather parameters, material variants, bounds, game adapter compatibility and gameplay clearance anchors. No executable scene scripts or hidden network URLs. Separate visual collision hints from game-owned authoritative collision geometry.

## Export requirements

Editable Blender master with bundled or explicitly immutable source dependencies; runtime self-contained core glTF/GLB by default. KTX2/compression and optional extensions only after importer support is qualified; preserve uncompressed master. PBR base colour in sRGB, normal/roughness/metalness/AO data linear; document channel packing and texel density. Preserve normal/tangent correctness, watertightness where meaningful, tile seams, material names and anchors across LODs. Terrain may intentionally be open at documented boundaries. Validate finite geometry, valid indices, UVs where required and no unintended holes.

Original PNG screenshots remain lossless; contact sheets are derivatives, not replacement evidence.
