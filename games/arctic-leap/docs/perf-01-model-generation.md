# PERF-01 — Polar bear producer performance

Scope: generation only; no rendering workflow, stage nomination, production asset or approval changes. Coordinate with PB-02–11, PERF-02–06 and PB-12 for independent exact-revision visual review.

## Observed baseline

[PB-11 run 52770737396](https://github.com/wvsever/IceCrisis/actions/runs/52770737396), job 163334553027, exact head `5fed6fa04f7a75893c827d785e270477f853a407`, Blender 4.5.14 LTS, one Blender thread and OPENBLAS_NUM_THREADS=1. The successful job did not nominate a test model; compatibility remained review-required.

| Phase | Observed time |
|---|---:|
| Blender acquisition | ~15 s |
| Generate integrated and Frost drafts and matched review renders | 205.7 s |
| Technical qualification incl. npm install | 12.1 s |
| Integrated variant launch to triangle-count log | 46.7 s |
| Frost variant launch (after integrated Blender exit) to triangle-count log | ~47.7 s |

Triangle counts: integrated skin 33,834; Frost skin 33,838; both locks 13,800 and details 7,870. Uploaded 35 files, 25,741,433 bytes. Cycles render memory messages are not process RSS and must not be used as full generation memory measurements.

## Implemented first increment

The unmodified field evaluates two seeded FBM noise terms over every sample, even where the exact body multiplier is zero. Keep the field arithmetic, grid, seeds, geometry and export configuration; evaluate these pointwise terms only on their nonzero support. The mesh domain contains 100 × 154 × 245 samples; 53.7344% are on that support. All-active batches retain the original fast path. Do not spatially cull smooth unions, substitute a coarser grid, reduce convergence thresholds or use approximate nearest-neighbour searches without independent geometry-equivalence evidence.

Local isolated kernel experiment using the exact noise functions, authored meshing grid, shift and mask, NumPy 2.3.5, OPENBLAS_NUM_THREADS=1; not Blender or GitHub runner timing. Before runs 1.730/1.770/2.173 s; after 0.847/0.804/0.910 s. Median 1.770 → 0.847 s (52.2% reduction, 2.09×). Median process peak RSS 101248 → 100108 KiB, including Python and NumPy initialization. All six accumulated checksums -180.64852154254913; sampled arrays compared numerically exactly. The signed representation of zero is not a promised kernel-level byte identity. Exact runtime export and topology still require full matched assembly qualification.

Reproduce from a clean checkout with NumPy installed:

```sh
export OPENBLAS_NUM_THREADS=1
python3 games/arctic-leap/factory/benchmark_bear_relief.py --mode verify
for i in 1 2 3; do
  python3 games/arctic-leap/factory/benchmark_bear_relief.py --mode before
  python3 games/arctic-leap/factory/benchmark_bear_relief.py --mode after
done
```

## Full-generation evidence

The producer now emits structured `BEAR_PERF` JSON log lines for preflight, implicit surface nets (including wrapped PB-11 field calls), component filtering/decimation/mouth cut, normals and UVs, weights, baking and groom payload, cards, facial detail, rig and animation, scene report, source save and GLB re-export. Wall time is measured by a monotonic clock. Linux peak RSS is a process high-water mark, not stage-local allocation; null means unavailable. The nested field timer records calls and sampled points; it is included in stage time, not additive. Timing data is not part of asset facts, hashes or manifests.

Run exact clean checkouts of the baseline and PERF-01 candidate with the same pinned Blender archive, runner type, thread count, variant and commands used in the PB-11 assembly job. Keep output directories outside the checkout. Compare at least three fresh processes per variant; report median and individual wall times and high-water RSS, and compare the saved/re-exported GLB hashes, geometry/topology, vertex attributes, textures, rig, clips, skin diagnostics and original matched screenshots. Blend masters contain nondeterministic addresses per producer.md, so do not equate differing blend hashes with geometry differences; retain exact individual provenance. Missing comparison evidence is not acceptance.

## Remaining optimization investigation

- Implicit geometry: isolate the PB-11 field composition and per-stage call counts. PB-03 inverse already uses a support mask, a bounded 32-iteration solve and a residual gate. Do not change those gates or sculpt parameters; profile before considering active-point convergence or reuse of invariant support calculations with PB-03.
- Mesh and UV: measure decimation, component filtering, unwrap and tangent repair independently before changing topology or island layout.
- NumPy: identify actual high-water allocations in coat baking and dilation; consider bounded temporaries and exact elementwise reuse, not global lossy downcasts.
- Skinning: measure adjacency reuse and pad nearest-neighbour search. Preserve tie ordering, weight normalization and the four-influence limit.
- Fur: measure seeded card generation and attribute transfer; preserve random sequence, density, lengths, UV payload and grooming topology.
- Texture: preserve dimensions, texel values and encoding/export rules. Measure rasterization, coat evaluation, normal map and padding separately.
- Parallelism: Blender bpy access remains on its main thread; never share live Blender objects between processes. Pure numerical workers need deterministic chunk/reassembly order, fixed seeds and bounded aggregate RSS. Do not enable more Blender threads for tangent export; producer.md documents nondeterminism.

No full after-generation time, full-process before/after RSS, or independent visual result is yet available. Do not extrapolate kernel savings to total workflow speedup. PB-11 retains integrated assembly and PB-12 independent artistic acceptance.


## Second increment: exact pad lookup and log visibility

PR #712 merged; exact-head [Producer QA 52774562334](https://github.com/wvsever/IceCrisis/actions/runs/52774562334) succeeded, including independent source re-export and integrated scene review. Job 163347647580 logged `ok polar-bear-cub 80.0s`. This is a canonical asset production duration, including extra validation and potential runner contention, not the integrated Frost DEV build time. The wrapper was capturing and discarding successful Blender stdout, so the detailed measurements were absent. Forward only `BEAR_PERF` records after successful worker execution; no workflow or candidate facts change.

The paw-pad nearest-surface lookup previously allocated a batch × candidates × 3 difference array before squaring and reducing. The revised lookup uses two batch × candidates matrices, in-place square/add, unchanged XYZ summation order, and original batch partition and first-index tie behavior. It does not approximate distances or change vertex weights intentionally.

Local isolated synthetic benchmark: 2,000 queries, 17,000 candidates, float64, NumPy 2.3.5, OPENBLAS_NUM_THREADS=1, fresh Python process per trial. All checksums 17,016,994; complete index-array comparisons passed for float32 and float64 and duplicate/equidistant ties, empty queries and single candidates.

| Metric | Before | After |
|---|---:|---:|
| Individual wall times (s) | 1.629, 3.361, 2.323 | 0.392, 0.422, 0.356 |
| Median wall time (s) | 2.323 | 0.392 |
| Median process peak RSS (KiB) | 193208 | 144744 |

Approximately 83.1% lower median kernel time and 25.1% lower process peak RSS on this fixture. Not a complete producer or actual pad-geometry measurement; the original timings varied substantially. Full exact-head GLB and integrated DEV comparison remain necessary.

```sh
export OPENBLAS_NUM_THREADS=1
python3 games/arctic-leap/factory/benchmark_bear_nearest.py --mode verify
for i in 1 2 3; do
  python3 games/arctic-leap/factory/benchmark_bear_nearest.py --mode before
  python3 games/arctic-leap/factory/benchmark_bear_nearest.py --mode after
done
```

Future producer QA logs should now make the actual bottleneck observable. Do not select more speculative changes to shared geometry or texture code until stage telemetry is reviewed.
