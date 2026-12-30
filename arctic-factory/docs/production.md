# Offline production pipeline

AF-PROD owns the terrain and Blender producer, AF-DATA inputs, AF-MAT material recipes, AF-COMP scene assembly. Each operation has a pinned toolchain, deterministic input manifest and bounded resource profile. Status: the [producer](../producer/README.md), materials, [composer](../scenes/README.md) and packaging exist for original synthetic sources and build AF-LANDSCAPE-001 as review-only DEV output. No external input, Blender master or production output exists.

1. Resolve exact licensed input receipts and dependency hashes. Normalize elevation to meters and local coordinates; preserve nodata masks and tile borders.
2. Build terrain meshes with documented resampling and adaptive detail; apply controlled erosion/rock strata, slope/aspect snow masks, glacier flow forms and shoreline transitions. Preserve real source and explicitly record artistic edits.
3. Generate reusable meshes/materials in Blender; maintain editable masters and separate generated runtime derivatives. Use documented physical scale; preserve UVs, normals, anchors, tile edges and material boundaries.
4. Generate composition from explicit placements and camera IDs; no unseeded randomness. Render neutral diagnostics and cinematic previews using fixed transforms and lighting.
5. Derive LODs, bake textures, validate geometry and asset contract. Compare full-quality and fast profiles before accepting optimizations; no silent quality loss.
6. Emit complete staging directory, manifest, original evidence and measured timings. Verify hashes before lossless transfer; do not overwrite existing revisions.
7. Register review-only DEV output through scoped PR after technical validation is implemented; nominate TST independently of production authority only when lifecycle guards exist.

Use stage-level profiling and content-addressed caches keyed by all relevant inputs; never reuse stale geometry after dependency changes. CPU Blender/Cycles is the baseline; EEVEE or GPU-assisted local preview is optional and cannot substitute for agreed qualification. Tests should use tiny deterministic synthetic fixtures, not require the entire landscape corpus.
