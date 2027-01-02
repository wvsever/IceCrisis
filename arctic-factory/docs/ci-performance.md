# GitHub Actions and resource management

AF-CI owns workflows and exact-head evidence; AF-PERF owns measurements and optimization. Use GitHub Free CPU runners only for mandatory CI, no paid GPU, remote GPU or AI API. Physical hardware is separate acceptance evidence, not a substitute for CI.

## Planned workflow tiers

| Tier | Trigger | Scope |
| --- | --- | --- |
| Contract | Relevant PR changes | Small schemas, unit/negative fixtures, paths, lifecycle and release guards |
| Producer | Relevant scoped PR or manual | Pinned inputs, bounded small asset profile, deterministic output checks |
| Visual | Manual or relevant targeted changes | Exact commit/revision, fixed capture catalogue, original PNG + receipt |
| Comprehensive | Explicit manual dispatch | Full-quality integrated scenes and comparison, bounded concurrency and retention |

Use immutable checkout and model/scene revision, pinned Blender/Node/Chromium, cache verified dependencies and intermediates, reuse exact validated builds, cancel obsolete optional runs, bound job timeout/concurrency, upload original artifacts with manifests and diagnostics even on failure. No comprehensive scene render as unrelated required PR check. Report runner queue and execution time, stage breakdown, peak process RSS (not renderer-only memory), asset size, capture count, artifact bytes and retention. Start with proposed 14-day screenshot retention; verify configuration and owner review before treating it as deployed policy. Retain durable evidence references and explicit expiry, use authorized lossless handoff when needed.

Software WebGPU must be verified by actual initialized backend and rendered frame; SwiftShader WebGL 2 is compatibility evidence only. Unsupported software features are disclosed, not counted as passed. Optimize only against comparable baseline outputs, fixed cameras and settings. Benchmark real devices with frame-time distributions, memory and quality profiles; do not set arbitrary hardware performance targets before measured baseline and review. Use adaptive quality and LOD without changing authoritative gameplay or silently reducing qualification resolution.

## AFR-11: lossless texture encoding (2 January 2027)

The PNG encoder used full-height Up and Sub filter buffers plus signed 32-bit cost temporaries. Process 64 rows at a time, carrying the original previous row across block boundaries, compute costs with signed 16-bit intermediates and wide sums, and pass the contiguous filtered buffer directly to zlib. Preserve filter choice (including ties), compression level, colour metadata, dimensions and pixels. The filtered scratch arrays scale with width rather than image area; the input, filtered output and compressed bytes still scale with image area.

An isolated local CPU microbenchmark of the old and new filter/compression algorithms used a deterministic 4096 × 4096 RGB uint8 random image (seed 42), zlib level 6 and three separate processes per variant. Median wall times: 2.252 s old, 1.986 s new (11.8% lower); median process peak RSS: 621.46 MiB old, 287.24 MiB new (53.8% lower). All six compressed streams had SHA-256 `d06280da38516233764d9292a7cb18fbd518754bf750924c2a88e18fe4915d62`. Thirty small RGB/16-bit byte-row fixtures also matched exactly. These are isolated algorithm measurements, not end-to-end texture generation, Claude Cloud qualification or render timings. Random data is a stress fixture, not visual evidence. The repository regression test compares complete PNG bytes against the original encoder, checks decoded pixels and exercises block boundaries, signed extremes, strided input and compression settings.

Historical REF [run 53037620965](https://github.com/wvsever/IceCrisis/actions/runs/53037620965) logged full landscape build 160.54 s, peak reported RSS 3564.4 MiB, package 124.7 MB; the capture ZIP was 2,759,437 bytes. This run predates subsequent package caching changes and is not a matched baseline for the encoder change. Do not extrapolate its timing to all assets or physical GPU performance.

Remaining evidence: matched original screenshots and current full-profile cold/warm runs for office, fjord, vegetation, fixed ships and industrial structures; actual Claude Cloud memory/time; separate Cycles CPU and software WebGPU timings; shader initialization, texture memory, artifact transfer and total runner minutes. Reuse AFR-10 capture infrastructure and existing producer timers. Compare exact inputs, resolution, camera, lighting, backend and artifact hashes; do not lower photographic quality. No independent visual acceptance is claimed by this change.


### AFR-11 follow-up: streaming texture compression

Against the merged row-block implementation, feed filtered blocks directly to a single zlib compressor without intermediate flushes, and use a contiguous byte view rather than copying the whole input with tobytes(). Noncontiguous input is normalized by NumPy. Keep one-shot compression for level 0, because stored DEFLATE block boundaries can otherwise change. Preserve the PNG chunk format, filter choices and decoded pixels. Compressed output still requires memory proportional to its size.

Local isolated CPU algorithm benchmark (4096 × 4096 RGB, zlib level 6, median of three fresh processes per variant):

| Input | Previous seconds | Streaming seconds | Previous peak RSS MiB | Streaming peak RSS MiB |
| --- | ---: | ---: | ---: | ---: |
| Repeated horizontal byte ramp | 0.5968 | 0.4507 | 241.66 | 148.43 |
| Random bytes, NumPy seed 42 | 1.6354 | 1.8336 | 335.23 | 242.20 |

Compressed streams matched SHA-256 on all repetitions for each input: ramp `a04525887d53ecd3b1cdf03e4abae1b645c15345e07d034017b60c735abeb355`, random `d06280da38516233764d9292a7cb18fbd518754bf750924c2a88e18fe4915d62`. These stress fixtures measure filtering and compression, not the complete PNG wrapper, actual Factory materials, or photographic output. The random input costs about 12% more wall time; the change prioritizes bounded memory for concurrent CPU production. Regression coverage compares full PNG bytes at levels -1 through 9 with multiple DEFLATE blocks, alongside earlier strided input and row-boundary tests. Full-scene measurements and original matched screenshots remain outstanding.


### AFR-11 follow-up: reusable Gaussian blur working buffer

The shared wrapping Gaussian blur (three box passes on each axis) previously copied both full-size prefix-sum intervals and allocated another full-size subtraction/division result on each pass. Use basic slicing views of the same prefix sums, subtract into the existing float64 working buffer, divide in place and release the padded input and prefix sums when no longer needed. Reuse wrapping indices across the three passes. Keep the original accumulation order, radius, boundary behavior, output float32 and C-contiguous layout; do not mutate the caller's input.

Isolated local CPU measurement, NumPy 2.3.5, deterministic 2048 × 2048 float32 standard-normal field (seed 42), sigma 32, median of three fresh processes per variant:

| Metric | Original | Optimized |
| --- | ---: | ---: |
| Wall seconds | 0.77446 | 0.65463 |
| Peak process RSS MiB | 304.75 | 207.59 |

All six outputs had SHA-256 `2120ad2de9237927696938bdef2bdc04ee6be2de5974886ae4b1fa6f4f2466e2`. The final explicit C-order allocation was also measured in three additional processes (median 0.67629 s and 207.55 MiB), with the same output hash. A standalone reproduction passed 378 byte comparisons over seven shapes, three dtypes, six radii and contiguous, reversed and Fortran-order inputs; the repository regression also checks layout, input isolation and read-only input. These are isolated synthetic field measurements, not full material synthesis or scene capture timings. Full repository tests, full-profile material hashes and matched original screenshots remain outstanding. No geometry, texture resolution, material recipe, rendering backend or maturity-stage changes.


### AFR-11 follow-up: bounded Worley cellular noise

Evaluate matching two-dimensional coordinate grids in blocks of 64 rows, sharing the hashed feature lattice and copying the five results into preallocated output arrays. Keep the existing evaluation path for small, non-grid and broadcast inputs. The neighborhood search, tie ordering, distance arithmetic, periodic coordinates, jitter and precision remain unchanged. The output arrays still scale with the field area, but large working arrays are bounded by block height.

Isolated local CPU benchmark, NumPy 2.3.5, 2048 × 2048 float32 regular coordinate grid, lattice 83 × 67, seed 42, salt 19, jitter 0.9, median of three fresh processes per variant:

| Metric | Unblocked | Blocked |
| --- | ---: | ---: |
| Wall seconds | 1.4171 | 0.9297 |
| Peak process RSS MiB | 465.93 | 223.14 |

All six runs produced the same SHA-256 over concatenated output array bytes: `e5d0bcbcd905e47f2552b9bb9eb7b8a38ee39cf5c52a543bed9488c21dbc8eec`. The standalone reproduction also passed 324 exact-array comparison cases across six shapes, two coordinate dtypes, three lattice sizes, three jitter settings and three memory layouts. Added repository regressions for these cases, read-only inputs and the legacy non-grid/broadcast path. This is a noise-operation microbenchmark, not a complete material or photographic scene benchmark. Full repository testing, actual material hashes and matched original screenshots are not yet verified by this work.


### AFR-11 follow-up: bounded gradient noise

Evaluate matching two-dimensional coordinate grids in 64-row blocks, using one shared normalized gradient lattice and one float32 output array. Retain the original interpolation, seed, periodicity, arithmetic order and non-grid/broadcast path. fBm continues using the same octave selection, rotations, accumulation and normalization; only its gradient evaluation is changed.

Isolated local CPU benchmark, NumPy 2.3.5, 2048 × 2048 float32 regular coordinates, lattice 83 × 67, seed 42, salt 19. Gradient results are medians of three fresh processes per variant; fBm (four octaves, gain 0.5) is a single completed before/after pair because the execution limit interrupted further runs.

| Operation | Original seconds | Blocked seconds | Original peak RSS MiB | Blocked peak RSS MiB |
| --- | ---: | ---: | ---: | ---: |
| Gradient (median of 3) | 0.62408 | 0.47994 | 381.58 | 149.60 |
| fBm (1 pair, preliminary) | 1.93054 | 1.60973 | 461.76 | 221.84 |

All six gradient outputs matched SHA-256 `eb1b2859a3d0e2ce5d07337839da5e76d5f97ec5571e1ec7279259bfc942d704`; both fBm outputs matched `796cc03997b9fb5d8a5211a174d4103027aafaf62c68974326c28a4d5614a86a`. A standalone local reproduction passed 648 byte comparisons (324 gradient and 324 fBm) across six shapes, two dtypes, three lattice sizes, three salts and three layouts. Repository regression coverage also includes non-grid, broadcast and read-only input cases. Full repository tests, complete material library hashes, Claude Cloud qualification and matched original screenshots remain outstanding. These synthetic field measurements are not full-scene timing or photographic acceptance evidence.


### AFR-11 follow-up: full material-library benchmark

Use the paired [benchmark harness](../tests/benchmark_materials.py) to measure the combined effect of PRs #1278, #1315, #1339, #1390 and #1416 on actual AF-MATERIAL-001 and AF-MATERIAL-002 production. Both variants use the exact same candidate Git snapshot, including current photographic recipes, source scans and material inventory. Only `materials_noise.py` and `materials_png.py` are restored from pre-optimization commit `01e98b0d3157df5b2ad52fc6856b3cc368484f9c` in the baseline variant. This is a controlled module comparison, not a comparison of two complete historical Factory releases.

From the repository root, with Python 3.11 (current patch version) and NumPy installed:

```sh
python arctic-factory/tests/benchmark_materials.py --profile full --threads 2 --repeats 3 --out /tmp/afr11-materials.json
```

Use a new report path for each run. Run in Claude Code Cloud with an actual CPU-only checkout for cloud-specific qualification. The existing pinned CI-compatible NumPy 1.26.4 can be used for a comparable run; record the actual Python, NumPy and zlib versions instead of mixing them. The dedicated optional [material benchmark workflow](../../.github/workflows/arctic-factory-material-benchmark.yml) runs a single full-profile pair per library when the harness changes, and supports manual fixture/full runs with one to three repetitions and bounded worker counts. It requires no GPU or paid external service and does not add a full material benchmark to every unrelated PR.

Each producer invocation starts in a fresh process, with identical seed, profile, thread count and single-threaded numerical-library settings; no producer cache. Wall time includes process startup and generation; hash verification runs afterward. Peak RSS is measured inside each producer process and includes its worker threads (not the whole runner). Repeated runs alternate variant order; one pair is preliminary. Reports retain exact source/module identities, actual timings, output file sizes, complete SHA-256 inventories, differences, per-variant medians and incomplete status when a run fails. Both libraries must match across every run, including manifests, before claiming byte-preserving full-library output. The report is stored outside Git; generated benchmark textures are temporary and not visual acceptance evidence.

Current evidence status: the full-library harness and focused tests are submitted, but neither an actual full-library run nor the new repository harness tests have been executed in the connector-only implementation session. Do not extrapolate earlier microbenchmarks into combined production savings. Obtain the actual CI report and a separate Claude Cloud run; matched original screenshots and geometry/LOD/scene-level performance remain separate outstanding work.


### AFR-11: measured full material-library results

[Run 53316029993](https://github.com/wvsever/IceCrisis/actions/runs/53316029993) completed successfully on PR #1450 at `a348283d713b5723c7aa2c907875da7c931fb05e`. All three harness tests passed and the report status was identical for every generated file. Full profile, two material worker threads, one fresh process per variant:

| Library | Baseline seconds | Candidate seconds | Baseline peak RSS MiB | Candidate peak RSS MiB |
| --- | ---: | ---: | ---: | ---: |
| AF-MATERIAL-001 | 9.79 | 8.59 | 570.2 | 462.5 |
| AF-MATERIAL-002 | 16.26 | 14.95 | 544.1 | 495.0 |

Combined optimization savings for these workloads are about 12.3% and 8.1% wall time, and 18.9% and 9.0% peak RSS, respectively. These are single paired measurements on a GitHub CPU runner, not statistical estimates or Claude Cloud measurements. [Original JSON report artifact](https://github.com/wvsever/IceCrisis/actions/runs/53316029993/artifacts/18472544644) expires January 16, 2027; durable measured values are recorded here. Material bytes matching does not replace matched scene screenshots.

### AFR-11 follow-up: bounded mesh face-normal generation

Compute area-weighted face normals in batches of 65,536 triangles, retaining the full ordered face array and the original nine bincount accumulation passes. Do not accumulate batches independently: that would change floating-point summation order. Geometry, winding, index order and final normal normalization remain unchanged.

Isolated local CPU benchmark, NumPy 2.3.5, 1025 × 1025 regular grid with height sin(x*0.03)*cos(y*0.02)*15, 1,050,625 vertices and 2,097,152 triangles, float32 positions and uint32 indices, three fresh processes per variant including normal normalization:

| Metric | Original median | Bounded median |
| --- | ---: | ---: |
| Wall seconds | 1.26326 | 0.73271 |
| Peak process RSS MiB | 557.59 | 293.85 |

All six final float32 normal arrays matched SHA-256 `6d8859d94dd5a1aa22c3c02834473d999489bb6cf132c073a0477ec7f6c01816`. Local standalone comparisons passed 126 cases spanning empty, partial and multi-batch meshes, degenerate geometry, two position dtypes, three index dtypes, reversed/Fortran layouts and explicit counts. Regression coverage is in the existing producer CI test module. The complete repository suite and matched original screenshots for this change are not yet executed in this session. This synthetic mesh measures the normal operation only, not full landscape production.


### AFR-11 follow-up: bounded exact LOD distance reductions

The surface-distance search needs only the nearest triangle distance per point, not the complete point-by-triangle matrix. Keep the existing exact kernel and candidate selection, evaluate at most 1,024 triangles per batch and reduce the minima. The existing path is retained for smaller candidate sets. No change to geometric error bounds, topology, tessellation or tolerance.

Local standalone reproduction of the current kernel and proposed reduction, NumPy 2.3.5, 256 points and 8,192 triangles sampled from a standard normal distribution with seed 42, float32 inputs, three fresh processes per variant:

| Metric | Original median | Bounded median |
| --- | ---: | ---: |
| Wall seconds | 1.23253 | 1.07138 |
| Peak process RSS MiB | 398.91 | 132.46 |

All six result arrays matched SHA-256 `4dfeb9e87f679009ced9f7bf5bd6522bfaff4050a4ac407223653745271cffaf`. Original wall times ranged from 1.179 to 1.457 s, bounded from 1.047 to 1.625 s; timing variability precludes a guaranteed speedup. Memory reduction was consistent. The standalone test passed 144 byte comparisons across batch boundaries, empty point arrays, degenerate triangles, two dtypes and three layouts. Repository regression also checks the nearest triangle in the final batch. The previous mesh-normal change passed Arctic Factory CI [run 53326726984](https://github.com/wvsever/IceCrisis/actions/runs/53326726984). New repository suite, full landscape timings, original matched screenshots and Claude Cloud qualification remain outstanding. The synthetic distance workload does not establish an end-to-end speedup.
