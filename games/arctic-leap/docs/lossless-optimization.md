# Lossless GLB preview optimization (first increment)
Refs #66. This opt-in tool removes unreferenced binary gaps and compacts core GLB JSON while preserving every buffer-view byte, relative overlaps, alignment and all non-layout JSON. It never rewrites the master, changes a candidate descriptor, promotes art, introduces compression, or claims engine acceptance. Already compact GLBs may yield no benefit. No mesh/texture/keyframe reduction or rendered comparisons yet.

Run from a verified immutable candidate snapshot (not a writable production master):
```sh
node games/arctic-leap/factory/optimize_glb.cjs CANDIDATE_DIR NEW_OUTPUT_DIR
```
The original canonical candidate must validate; both original and derived GLB pass the canonical model inspector. The output directory must not exist and must be outside the source snapshot and repository (including symlink-resolved parent paths). The derivative identity binds the original candidate revision, source and runtime SHA-256, algorithm version and derived SHA-256. Output is a review-only GLB and measured JSON report; it is not a new candidate or preview distribution manifest. Use an independently verified committed snapshot for production measurement.

Metrics: GLB bytes, scene-instance triangle and vertex counts, draw calls, estimated decoded texture memory, unique animation-referenced buffer-view bytes (may include shared/interleaved data), and elapsed validation plus optimization time. The equality proof is core data equality, not rendered deviation or measured GPU performance. Unknown extension objects fail closed. Fixture evidence in Actions is synthetic and cannot establish production savings. LODs, animation simplification, texture/material optimization, integration with preview packaging and private engine testing remain open.
