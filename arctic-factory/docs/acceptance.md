# Independent visual and technical qualification

AF-QA is independent of producer and integration work. Require exact commit, asset revision and complete dependency closure, actual loaded bytes and renderer, not just a successful workflow. No self-certification, placeholder evidence or approval by contact sheet alone.

## Acceptance matrix

| Domain | Required evidence | Failure examples |
| --- | --- | --- |
| Provenance | Licensed source, hash, reproducible toolchain and transformations | Missing licence, unpinned input |
| Editable master | Reopen and inspect, documented source dependencies | Broken links, missing textures |
| Geometry | Units/bounds, seam checks, valid topology, LOD anchors | Cracks, NaNs, mismatched borders |
| Materials | PBR correctness, close-up original images | Repeating noise, unrealistic ice glow |
| Composition | Neutral and cinematic fixed views plus gameplay perspectives | Synthetic silhouettes, flattened depth, obscured route |
| Runtime | Actual WebGPU rendered frames, loaded asset SHA-256, safe fallback tests | Silent fallback, wrong revision |
| Performance | Comparable measured timings/memory/size, representative physical device results | Missing baseline, hidden quality reduction |
| Evidence | Original PNG, dimensions, hash, stable case IDs, exact camera and lighting, workflow/artifact reference | Missing, substituted, expired, corrupt captures |
| Release | Stage and dependency guard, independent authorized review and owner approval | DEV/TST leakage, missing or revoked receipt |

Baseline case catalogue: overview, low waterline, mountain silhouette, glacier front, crevasse close-up, shoreline/rock, snow/ice material, tile boundary, distant LOD, golden-hour overview, overcast neutral overview, and game-specific camera views. Capture full 1920×1080 lossless PNG where suitable; record exact viewport/DPR, fixed camera transform/FOV, time, seed, lighting, backend, renderer/version and asset identities. Use matching case IDs for comparisons; inspect originals and record defect severity, location, owning workstream and corrective evidence. No arbitrary pixel-equality requirement across hardware; require deterministic inputs and justified tolerances for technical comparisons.

Positive and negative tests: wrong revision/backend, missing texture, invalid transform, edge discontinuity, corrupt/substituted PNG, missing or duplicate case, stage leakage and inaccessible artifacts. No silent fallbacks or skipped tests counted as qualified. Acceptance is blocked by unresolved critical defects, absent independent authority or missing mandatory evidence. Record limitations and explicit owner decision for any exception.
