# Lossless GLB preview optimization (first increment)
Refs #66. This opt-in tool removes unreferenced binary gaps and compacts core GLB JSON while preserving every buffer-view byte, relative overlaps, alignment and all non-layout JSON. It never rewrites the master, changes a candidate descriptor, promotes art, introduces compression, or claims engine acceptance. Already compact GLBs may yield no benefit. No mesh/texture/keyframe reduction or rendered comparisons yet.

Run from a verified immutable candidate snapshot (not a writable production master):
```sh
node games/arctic-leap/factory/optimize_glb.cjs CANDIDATE_DIR NEW_OUTPUT_DIR
```
The original canonical candidate must validate; both original and derived GLB pass the canonical model inspector. The output directory must not exist and must be outside the source snapshot and repository (including symlink-resolved parent paths). The derivative identity binds the original candidate revision, source and runtime SHA-256, algorithm version and derived SHA-256. Output is a review-only GLB and measured JSON report; it is not a new candidate or preview distribution manifest. Use an independently verified committed snapshot for production measurement.

Metrics: GLB bytes, scene-instance triangle and vertex counts, draw calls, estimated decoded texture memory, unique animation-referenced buffer-view bytes (may include shared/interleaved data), and elapsed validation plus optimization time. The equality proof is core data equality, not rendered deviation or measured GPU performance. Unknown extension objects fail closed. Fixture evidence in Actions is synthetic and cannot establish production savings. LODs, animation simplification, texture/material optimization, integration with preview packaging and private engine testing remain open.

## Opt-in exact index-width profile (refs #66)

```sh
node games/arctic-leap/factory/optimize_glb.cjs CANDIDATE_DIR NEW_OUTPUT_DIR --profile core-glb-u16-indices-v1
```

The default gap-repack profile remains unchanged. The explicit core index profile attempts to convert eligible unsigned 32-bit triangle index accessors to unsigned 16-bit indices. Only exclusive, entire, tightly packed index views with no overlap, sparse, image, attribute, skin or animation sharing qualify. Values above 65534 are not converted (primitive-restart sentinel); scanning is bounded to one million index elements. Other layouts are left intact rather than guessed. The smaller of the ordinary repack and converted package is selected, with the original preferred on ties. Both inputs and results pass canonical structural validation. An independent comparison verifies every decoded index in the same order, every other buffer-view byte, alignment and all other core JSON properties. This is exact core geometry data equality, not a rendered comparison. The profile uses only baseline glTF component types; private engine decoder and index-buffer compatibility are unverified.

The report includes the selected algorithm identity, converted accessor IDs, unique mesh index accessor logical payload bytes before and after, GLB bytes, elapsed milliseconds and process-lifetime peak RSS in KiB (not isolated incremental memory or GPU allocation). The logical payload reduction does not guarantee GPU allocation reduction or frame-rate improvement. Synthetic fixture evidence is emitted separately in exact-head Actions. LODs, vertex merging, texture resampling, animation compression, rendered QA, runtime package integration, and measured engine performance remain outstanding. No production masters are modified.

## Geometry upload-payload accounting

Optimization evidence now records `geometryReferencedViewBytes` for all declared mesh definitions, including vertex attributes, morph targets and sparse accessor backing views, and index data. It computes a union of physical byte ranges separately for vertex/index and across both; repeated references, instancing, shared/interleaved views and overlapping ranges do not inflate the combined count. Whole views may include stride padding or unrelated shared bytes. These are stored source-payload measurements, not actual GPU allocations; driver alignment, deinterleaving, runtime buffers, texture upload, duplicated instances and engine resource lifetime are unknown. The lossless profiles require invariant vertex bytes and exactly the expected index and combined byte reduction. No claim is made about LOD, texture or animation compression, rendered quality, or frame rates.
