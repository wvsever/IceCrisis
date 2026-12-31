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


## Third increment: measured baking bottleneck and exact sparse atlas padding

Merged #741 passed [Producer QA 52792508747](https://github.com/wvsever/IceCrisis/actions/runs/52792508747), job 163409126627, exact head `631780921f3c517360dc7d5a026826f3e5af8f16`. Canonical bear production reported 69.9s versus 80.0s in the preceding run. This is an observed CI difference, not a controlled causal comparison.

Actual Blender stage telemetry:

| Stage | Wall seconds | Process peak RSS (KiB) |
|---|---:|---:|
| Preflight | 0.117 | 265352 |
| Implicit surface nets | 18.799 | 356008 |
| Component/decimation/mouth cut | 1.377 | 410020 |
| Normals and UV | 0.711 | 410020 |
| Skinning weights | 1.454 | 410020 |
| Texture bake and groom payload | 29.503 | 1294588 |
| Fur cards | 1.222 | 1294588 |
| Facial details | 0.578 | 1294588 |
| Rig and animation | 2.995 | 1294588 |
| Complete model build | 56.764 | 1294588 |
| Runtime re-export | 3.010 | 1294588 |

Implicit field: 121 calls and 5,383,952 points in surface nets; 18.612s inside the field. Baking and implicit geometry account for ~85% of build time. This profile is canonical, not PB-11 Frost DEV.

Replace only bear coat atlas dilation with a sparse frontier implementation. Keep the 12 synchronous passes, wraparound neighbours, exact accumulation order and original covered mean. Only newly reached texels need colour accumulation. Shared core.dilate remains unchanged for other assets. No texture resolution, filtering, quality, geometry, groom or export settings change. Split timing into rasterize, coat evaluation, normal/map assembly, atlas padding, encode/material and groom payload.

Local NumPy 2.3.5 experiment, one OpenBLAS thread, separate processes, 2048 × 2048 × 6 float32 synthetic island atlas, twelve passes. Exact bitwise equality verified across full-size, small, rectangular, single-covered, all-covered and wraparound cases.

| Metric | Before | After |
|---|---:|---:|
| Individual wall times (s) | 3.365, 3.424, 3.369 | 0.498, 0.563, 0.503 |
| Median wall time (s) | 3.369 | 0.503 |
| Median process peak RSS (KiB) | 640192 | 401816 |
| Float64 sum of result (all runs) | 12580076.313980639 | 12580076.313980639 |

85.1% lower median kernel time (~6.7×) and 37.2% lower isolated process peak RSS. These are synthetic atlas measurements, not full Blender results.

```sh
export OPENBLAS_NUM_THREADS=1
python3 games/arctic-leap/factory/benchmark_bear_padding.py --mode verify
for i in 1 2 3; do
  python3 games/arctic-leap/factory/benchmark_bear_padding.py --mode before
  python3 games/arctic-leap/factory/benchmark_bear_padding.py --mode after
done
```

Next inspect actual substage telemetry, particularly coat evaluation and encoding, before further changes. Exact-head full producer QA and integrated Frost matched qualification remain outstanding for this increment. No changes to rendering workflows or approved assets.


## Fourth increment: exact lattice noise reuse

Merged #759 passed [Producer QA 52830133947](https://github.com/wvsever/IceCrisis/actions/runs/52830133947), job 163537458481, exact head `972c81f922ce72356d073b3c94553f75d8be7d3d`. Canonical bear production 47.7s; model build 39.931s; peak Blender RSS 1253296 KiB. Prior observed production times 80.0s and 69.9s are from different CI runs, not controlled causal measurements.

| Stage | Wall seconds |
|---|---:|
| Implicit geometry | 10.914 |
| Rasterize | 1.279 |
| Coat evaluation | 18.447 |
| Normal and map assembly | 0.410 |
| Atlas padding | 0.558 |
| Encode and material | 1.418 |
| Groom payload | 0.056 |

Coat evaluation and implicit geometry comprise 74% of build time. The existing value noise recomputes three lattice products for each of eight corners and allocates signed 64-bit intermediates, although every hash stage is reduced modulo 2**32. Bear-specific noise now uses unsigned 32-bit modular arithmetic, reuses the lattice products and adds each corner's constant offset. The original seed, interpolation polynomial, float32 accumulation order, octave progression and noise field are unchanged. Scalar calls fall back to the original implementation. Shared core noise remains unchanged for other assets.

Local NumPy 2.3.5 experiment, OPENBLAS_NUM_THREADS=1, 54 evaluations of 400,000 synthetic coordinates, three fresh processes per version. Bitwise equality checked against the original noise across multiple seeds, negative and lattice-boundary points, strided/empty and multidimensional inputs. Timing excludes fixture generation.

| Metric | Before | After |
|---|---:|---:|
| Individual wall times (s) | 6.818, 6.500, 6.163 | 2.402, 2.415, 2.376 |
| Median wall time (s) | 6.500 | 2.402 |
| Median peak RSS (KiB) | 142936 | 138208 |
| Checksum (all runs) | 1063.7341468349314 | 1063.7341468349314 |

63.0% lower isolated kernel time, 2.71× speedup. This is not a measured total coat or Blender speedup. The committed regression additionally checks scalar and FBM cases; run it at exact head.

```sh
export OPENBLAS_NUM_THREADS=1
python3 games/arctic-leap/factory/benchmark_bear_noise.py --mode verify
for i in 1 2 3; do
  python3 games/arctic-leap/factory/benchmark_bear_noise.py --mode before
  python3 games/arctic-leap/factory/benchmark_bear_noise.py --mode after
done
```

Exact-head Producer QA, actual integrated Frost timings, matched runtime bytes and independent visual qualification remain pending. No changes to rendering workflows or approved assets.


## Fifth increment: reduce rasterization peak allocations

Merged #783 passed [Producer QA 52845907883](https://github.com/wvsever/IceCrisis/actions/runs/52845907883), job 163591045025, exact head `ec6b29ba9efa89135d9c2ce9c171203c3b324b65`. Canonical bear production 50.9s, model build 42.624s, coat evaluation 17.507s, implicit geometry 11.956s. The preceding run took 47.7s overall and 18.447s for coat evaluation: no demonstrated overall speedup from #783 in these uncontrolled comparisons. Peak RSS reached 1088432 KiB during rasterization, rising to 1258456 KiB at material encoding.

The shared rasterizer accepts a keyword-only pixel-work budget with its original 3,000,000 default. Only the bear opts into 750,000. Triangle order, barycentric arithmetic, resolution, clipping and attribute writes stay unchanged. A single oversized triangle still runs whole, so this is not a hard memory cap for arbitrary UVs. Release bear-only baked attributes, coat results, mask and maps after their final use; this does not change arithmetic or the material inputs. No renderer or approved asset changes.

Local experiment (NumPy 2.3.5, OPENBLAS_NUM_THREADS=1, fresh processes, exact rasterizer code reproduced from repository): 2048 × 2048 atlas, seven float32 attributes, 18,432 triangles, float64 UVs, all 4,194,304 pixels covered. Verified bitwise equality of the atlas and mask on the full fixture and float32/64 overlapping, degenerate, clipped, oversized-triangle and empty fixtures.

| Metric | Before | After |
|---|---:|---:|
| Individual wall times (s) | 3.381468, 3.385040, 3.562833 | 2.998398, 3.315090, 3.290126 |
| Median wall time (s) | 3.385040 | 3.290126 |
| Median peak RSS (KiB) | 1140680 | 480848 |
| Float64 atlas sum (all runs) | 14676960.485357523 | 14676960.485357523 |

57.8% lower isolated peak RSS and 2.8% lower median wall time. Synthetic fixture, not actual bear UVs or full Blender memory. The lifetime changes have not separately been timed. Reproduce using the committed harness:

```sh
export OPENBLAS_NUM_THREADS=1
python3 games/arctic-leap/factory/benchmark_bear_rasterize.py --mode verify
for i in 1 2 3; do
  python3 games/arctic-leap/factory/benchmark_bear_rasterize.py --mode before
  python3 games/arctic-leap/factory/benchmark_bear_rasterize.py --mode after
done
```

Exact-head full Blender QA, actual after-generation RSS, matched integrated Frost source/runtime qualification and independent visual acceptance remain outstanding.
