# AR-12 — Native WebGPU performance qualification

Tracking [#804](https://github.com/wvsever/IceCrisis/issues/804). Source audit pinned main `c8bdf2e26c285190f280a2d653c3a8221e1142d3`. Follow [rendering strategy](rendering-strategy.md); coordinate with GPU-10 (#345), WG-10 (#517), WG-09 (#636), VQ-14 (#419), WG-08 and AR-01–14. No exclusive claim or physical-GPU result.

## First increment: frame cadence

NodeStats already reports rolling active-frame p50/p95/p99, CPU render submission, delayed WebGPU timestamps, queue fences, startup phases, draw/triangle counters and scene resolution share. Preserve these contracts. The additive `frameCadence` diagnostic reports the lifetime of the current NodeStats collector, not across renderer recovery/reconstruction. `intervals` and `activeIntervalMs` cover only valid consecutive active-frame intervals; `longestIntervalMs` is null before measurements. `relativeSlowdowns/comparablePairs` describes intervals at least twice their immediate predecessor. This ratio is descriptive, not an FPS budget, GPU bottleneck classifier or acceptance threshold. Sustained slow rendering may show no relative spikes; inspect percentiles and elapsed time as well. Pause and invalid clock boundaries break continuity. The existing rolling 600-sample percentiles remain. No new GPU queries, readback, waits, frame allocation or quality decisions.

## Benchmark protocol

Use the existing exact-head runtime/visual evidence receipts, deterministic replay and actual backend diagnostics. Before/after runs must match hardware and power mode, OS, browser and version, backend, viewport/DPR, model stage and revision, seed, camera, light/weather, quality, workload toggles, warmup and sample window. Record exact commit/build hash and asset receipts for each variant. Keep cold startup, warm startup, steady play and recovery separate. Capture reports at segment boundaries; a rolling report is not a full long-session distribution. For long tests also retain interval counts and longest gaps, report renderer reconstruction separately, and do not infer missing data from zero percentiles.

- Functional CI: strict actual native backend, validation, lifecycle, deterministic gameplay and structural budgets. Existing mandatory checks unchanged.
- Software-rendered benchmark: record software evidence and exact browser environment; compare only matched software conditions, not physical-GPU FPS.
- Physical GPU benchmark: local, opt-in integrated/discrete devices, no production fingerprint telemetry. Mark unknown device class as unknown; a native WebGPU backend alone does not establish hardware acceleration.

Run stationary inspection, deterministic locomotion/jump/swim and water exit, demanding ocean/ice scenery, snowfall/aurora and combined advanced features. For each optional component use paired enabled/disabled cases, then the combined workload; retain matched original screenshots and gameplay outcome. Repeat fixed quality/resolution before testing adaptive quality separately. Record resolution changes and delayed-sample validity. Do not mix screenshot encoding or startup with active gameplay timing.

## Attribution and remaining work

| Signal | Current evidence and constraint |
|---|---|
| Frame pacing | Rolling active-frame distribution plus lifetime cadence observations |
| CPU | Render submission elapsed, not whole-frame CPU execution |
| GPU | Optional delayed timestamp samples; queue fences are wall latency, not execution |
| Startup | Sequential compilation/submission/fence phases; not isolated GPU compile costs |
| Complexity | Draw/triangle counts; not complete dispatch, particle or residency metrics |

Next increments: coordinate AR-01 per-pass query ownership and bounded sampling; explicitly handle unsupported timestamp features and disjoint/invalid generations. Add compile diagnostics and cold/warm measurements, compute dispatch and feature complexity counters, resource ownership and estimated byte ledger with WG-08; distinguish estimated allocation size from actual residency. Collect representative physical-device evidence before setting numerical regression budgets with AR-14. Use same-class repeat distributions and reviewed thresholds; never derive physical performance gates from software CI. Keep expensive feature activation conditional on reviewed visual and performance evidence. No optimization or release acceptance established here.

## AR-12.2a — existing native render-pass attribution

Baseline `70ba77696fcb2d68d2ad3308a19d1d3544cf99a6` (includes merged #810). NodePresentation already obtains separate Three GPUTimer results for the mirror and scene; the aggregate promise sums them for the established adaptive-resolution controller. Expose both original promises independently through `webgpuTiming.renderPasses.mirror` and `webgpuTiming.renderPasses.scene`. No new timestamp queries, queue fences, awaits or changes to the adaptive controller. Each reports its own bounded 600-sample distribution, pending and discarded counts. A rejected, absent, non-positive, non-finite or retired-session result is not a GPU sample. No mirror pass is not zero GPU time. Only active debug timing sessions after first-frame warmup participate.

The scene sample can include nested shadows or renderer work; the mirror sample can include its own preparation. Neither isolates a material, compute dispatch, individual shadow or final canvas quad. The aggregate timing and existing estimated presentation allowance remain unchanged. The diagnostics can mix resolutions within a session, so controlled comparisons must fix resolution or segment evidence by configuration. Unsupported timestamps remain explicit. Actual physical-GPU cost and profiling overhead are unmeasured.

AR-01 now supplies NativeCompute with logical allocation reservations, submission counts, last CPU submission duration and shader compilation messages. Reuse that ownership for compute timing; do not time the queue fence as a compute pass or add competing resource allocation. Coordinate native and TSL compute instrumentation with AR-01; the exact compute evidence work in #825 is separate. Per-compute-pass timestamps, resource totals beyond logical compute reservations, and physical benchmarking remain open.

## AR-12.2b — native compute profiling

Baseline `048a92ec59b1f801585a3364fb02a6eb79e93556`, includes merged #831. Extend the existing AR-01 NativeCompute session with bounded label attribution (32 labels, 128 characters each, overflow aggregate, rolling 120 samples). Native and TSL CPU submissions and native shader-diagnostics/pipeline-creation wall times are distinct; failed compilation attempts are counted. The dispatch and indirect draw counts describe calls successfully encoded through service helpers, not necessarily queue completion, indirect workgroup counts or shader invocations. TSL submissions are not individual dispatch counts. Logical resource reservations remain non-VRAM measurements.

`profileComputePass(label, encode)` is an explicit isolated benchmark method, not the normal gameplay submit path. It executes exactly one native compute pass on the admitted device. If timestamp-query is supported, it writes begin/end timestamps, resolves two unsigned nanosecond values into a 16-byte buffer and asynchronously maps a separate 16-byte buffer; one probe can be outstanding, 32 bytes are charged to the existing logical budget, and resources are released on completion, failure or device loss. Query-set implementation overhead is not estimated. Unsupported features execute the same pass without a query; zero/reversed/unrepresentable timestamps are discarded, not reported as zero GPU time. No per-frame fence or readback added to ordinary submit. The timestamp measures the pass, not CPU encode/submit or map latency. Do not await the benchmark in gameplay. TSL GPU timestamps and continuously sampled integrated workload timings remain separate follow-ups.

The existing AR-01 software fixture retains its original receipt and tests a distinct timestamp probe on the replacement device; it checks validation, cleanup, capability-dependent timing status, and workload counters. Software timestamps are not representative hardware performance; a discarded sample is not qualification. Unit coverage includes cardinality, overflow, counts, timing distributions and bigint conversion. Actual CI and physical measurements remain required.
