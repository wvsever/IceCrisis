# PERF-02 — offline anatomical inspection rendering

Review-only, experimental. No production asset, canonical model, PB-08 historical revision, existing PB-11 assembly or mandatory workflow is changed.

## Observed baseline

[PB-11 run 52770737396](https://github.com/wvsever/IceCrisis/actions/runs/52770737396), job 163334553027, source 5fed6fa04f7a75893c827d785e270477f853a407, Blender 4.5.14: 24 completed 512×512 RGB PNGs, 8 Cycles CPU samples, seed 0, denoising enabled. Sum of Blender-reported render durations: 106.84 s; individual 3.19–6.55 s; saving 0.02–0.06 s. Command line passed -t 1; legacy renderer sets FIXED 4 scene threads. Do not equate either with measured effective CPU utilization. Logs show repeated scene BVH construction, but the first capture reaches sample 0 in about 0.06 s, so sampling and denoising deserve more attention than PNG encoding or BVH alone.

## Experiment

Use the original matched PB-11 output artifact, extracted outside the repository. The directory must contain integrated/ and frost/, each with assembly.json and either candidate/master.blend or the uniquely verified immutable revision directory containing master.blend and candidate.json. Retain the original evidence. Run from a clean exact checkout with pinned Blender on a Linux CPU runner:

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 \
  -P games/arctic-leap/factory/pb11_render_benchmark.py -- \
  --expected-head "$(git rev-parse HEAD)" \
  --source-head 5fed6fa04f7a75893c827d785e270477f853a407 \
  --assembly-root /tmp/pb11-assembly \
  --out /tmp/perf02-trial-1 --threads 2
```

Choose threads within measured runner affinity and CPU quota; two is an experimental example, not a recommended universal value. Do not pass -t unless evaluating that command-line override explicitly. Repeat with --candidate-first and a fresh output directory to expose cache/order effects. Repeat with --disable-persistent and different thread counts to isolate effects. Record actual runner configuration and job timing. Peak RSS recorded in performance.json is cumulative across the Blender process; collect independent process peak RSS for authoritative per-profile memory comparison.

The control invokes the existing PB-11 renderer. The candidate uses one scene per variant/profile, groups six camera positions by material/visibility mode, enables Cycles persistent data by default and configures bounded scene threads. Both reopen the identical saved master; neither calls model generation, changes the input, nor saves a diagnostic scene. Both preserve denoising, seed, camera transforms, lights, exposure, resolution, PNG and output filenames. The default candidate preserves eight samples; explicit two/four-sample experiments are diagnostic only. The candidate renderer mirrors the pinned baseline setup; comparison rejects discrepancies in camera/light/resolution metadata. Each trial retains 48 original images (24 per profile) and measures elapsed time and decoded image differences for every case.

## Acceptance and follow-up

- Keep the existing renderer as the qualification control until repeated paired benchmark evidence and original-image review establish equivalence.
- Require all 24 cases in each profile, matched camera/light/resolution metadata, correct lossless PNG dimensions/format, unchanged master SHA-256 and exact provenance.
- Exact decoded pixel equality is a conservative signal, not independent artistic acceptance. Investigate every nonidentical image at full resolution; do not silently approve any differences. If a candidate introduces differences, review them and establish an explicit criterion before adoption.
- Record render-only wall time, process CPU usage, per-profile peak RSS and full job time; account for warm/cold order and runner variability. Do not claim a speedup from this implementation alone.
- Evaluate EEVEE only as a separate explicitly labeled nonqualification experiment on supported software rendering; do not substitute it for Cycles. Evaluate adaptive sampling, changed denoising/sample settings and parallel camera workers separately after lossless-equivalent optimizations are measured. Avoid oversubscription and duplicate model generation. Do not prioritize changing PNG compression without evidence.
- Coordinate optional runner execution and evidence retrieval with the other PERF workstreams. No changes to unrelated mandatory PR checks and no paid/GPU infrastructure.

## Measured persistence results (2026-12-30)

[Successful run 52778958760](https://github.com/wvsever/IceCrisis/actions/runs/52778958760), benchmark head 34b01ae8aa3c28935a327492d283720a890674d8, source artifact 18250150747, output artifact [18251694022](https://github.com/wvsever/IceCrisis/actions/runs/52778958760/artifacts/18251694022). Output ZIP SHA-256 fc56c4eaaa06b610a614b4aeec24bd0396f4d5635e4a5e971946808575f415df verified locally, including archive CRC, all 144 original 512×512 RGB PNGs, per-image SHA-256 against reports, and independent Pillow decoded pixel comparison. All 72 matched pairs were identical. Representative Frost side, face and forepaw clay/cards-on original images visually inspected; this is not PB-12 artistic acceptance.

| Trial | Control seconds | Candidate seconds | Identical pairs | Process peak RSS KiB |
| --- | ---: | ---: | ---: | ---: |
| Forward | 76.300 | 74.722 | 24/24 | 770444 |
| Reverse | 75.776 | 74.645 | 24/24 | 766520 |
| No persistence | 75.625 | 75.540 | 24/24 | 760848 |

Four CPU affinity slots and four configured scene threads for both profiles; whole-process CPU utilization 382–386%. Mean forward/reverse duration reduction 1.78%, grouping alone approximately 0.11%. Process peak RSS is a combined trial measurement, not an isolated profile measurement. Historical 106.84 seconds is not a controlled direct comparison; its command-line thread settings differ. Do not claim a larger attributable speedup. Persistent data is equivalent for these two masters under tested conditions, with marginal benefit. Preserve existing qualification renderer unchanged.

## Sampling and thread experiments

The manual workflow offers persistence and sampling-threads suites. The latter runs candidate samples 4 and 2 at bounded runner threads and an eight-sample candidate at up to two threads, always compared with the existing eight-sample control. It retains all 24 original pairs per trial and records actual sample count, engine, device, seed, adaptive settings, denoising, decoded-channel RMS/mean/max differences and changed-channel fraction. Reduced samples are labeled experimental-fast-inspection-only, never qualification; compare original images and investigate fur/face/paw detail changes before any diagnostic adoption. No silent reduction or approval threshold. The two-thread trial is a serial workload comparison, not a measured parallel-camera throughput result. EEVEE and denoising changes remain separate experiments.

No production authority or artistic acceptance is implied.

## Measured sampling and thread results (2026-12-30)

[Successful run 52792275791](https://github.com/wvsever/IceCrisis/actions/runs/52792275791), benchmark head 768ea32f995731c913a61e7f9967d1afee0997ef, output [artifact 18259540570](https://github.com/wvsever/IceCrisis/actions/runs/52792275791/artifacts/18259540570), ZIP SHA-256 c7b997f55afb34090aa85f7650e6849677cdbcedd96b3aff7903821b3fad3e5c. Independently verified archive CRC, 144 original 512×512 RGB PNGs, report SHA-256 bindings and decoded RGB pixel comparisons using Pillow/NumPy.

| Trial | Control seconds | Candidate seconds | Identical pairs | Mean image RGB MAE (8-bit channel units) | Maximum channel delta |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4 samples, 4 threads | 42.426 | 34.573 | 0/24 | 0.4163 | 74 |
| 2 samples, 4 threads | 41.721 | 30.818 | 0/24 | 0.5425 | 98 |
| 8 samples, 2 threads | 41.425 | 48.069 | 24/24 | 0 | 0 |

Within-run time reductions 18.5% and 26.1% for four and two samples; two-thread sequential candidate 16.0% slower. Earlier persistence timings were collected on a different run and are not directly comparable. Whole-process CPU utilization 372%, 380%, 282%, respectively. Representative integrated side and hindpaw original renders inspected at native size: reduced samples alter fine coat shading and strand edges, despite broadly comparable silhouettes. Retain the eight-sample qualification configuration; lower samples are diagnostic experiments, not approved defaults.

## Parallel worker experiment

The parallel-workers suite compares two sequential four-thread control processes with two concurrent two-thread candidate processes. Each process opens one immutable saved variant master once and renders all 12 original captures; no model generation or asset changes. Workers are pinned to disjoint CPU affinity sets, require four allocated CPU slots, preserve eight samples, and record individual peak RSS, scene settings, original PNG hashes and exact provenance. Compare 24 pairs per trial and run both execution orders; group wall time includes process startup, scene load, render, hashing and worker reports, not the sum of overlapping individual render times. Per-process RSS is not simultaneous aggregate peak memory. This measures parallel independent variant camera groups, not per-camera sharding within one model. No performance or visual-equivalence claim for the new suite until actual execution and original-image review.

## Measured parallel rendering results (2026-12-30)

[Successful run 52830037116](https://github.com/wvsever/IceCrisis/actions/runs/52830037116), benchmark head 690f4b57dd5cf5be6c20ce7a97cbd0a1a4399249, output [artifact 18273024828](https://github.com/wvsever/IceCrisis/actions/runs/52830037116/artifacts/18273024828), ZIP SHA-256 b2fa6ae826d6940204c17c58de55b873b19c136dba0172c36f6151c2093ad2bc. Downloaded exact ZIP, verified CRC and report comparison hashes, independently decoded all 96 original RGB PNGs with Pillow and confirmed 48/48 identical pairs at 512×512.

| Trial | Sequential group seconds | Parallel group seconds | Identical pairs |
| --- | ---: | ---: | ---: |
| Forward | 67.206 | 63.329 | 24/24 |
| Reverse | 65.953 | 63.109 | 24/24 |

Mean duration reduction about 5.05% (3.36 seconds); candidate workers peak individually at 716312–719420 KiB, sequential control workers at 729364–763144 KiB. Concurrent aggregate peak RSS was not measured. Keep parallel mode optional: marginal gain and increased possible aggregate memory, not universal default. This is measured for two original saved variants on one runner, not current Frost or a general hardware guarantee. No additive speedup claim across different experiments.

## Denoising and adaptive sampling

Original control has eight samples, adaptive sampling enabled, threshold 0.01, automatic minimum (0), denoising enabled. The denoise-adaptive suite retains eight samples, matched cameras, lighting, seed and output dimensions, and explicitly tests three diagnostic-only configurations: denoising off, fast denoising prefilter, and relaxed noise threshold 0.1 with minimum two samples. Persistence is disabled in these candidates to reduce confounding; candidate mode grouping remains a small previously measured difference. The fast-prefilter and relaxed options are not approved quality settings; compare original PNGs, record timing and investigate any pixel changes, including facial/coat details. Eight-sample standard remains the qualification control. Parallel workers reject diagnostic overrides.

EEVEE is not a native CPU renderer: the [Blender 4.5 manual](https://docs.blender.org/manual/en/4.5/render/eevee/limitations/limitations.html) explicitly identifies GPU rendering and no planned CPU software support. Do not introduce paid/GPU infrastructure or treat a software graphics shim as supported or qualified performance. An optional local EEVEE diagnostic evaluation on a supported graphics device could be useful for geometry, but is outside the current CPU-only runner lane; no EEVEE performance measurement or image comparison is claimed.

The new denoising/adaptive trials have not yet been executed or qualified.

## Measured denoising and adaptive results (2026-12-30)

[Successful run 52845832830](https://github.com/wvsever/IceCrisis/actions/runs/52845832830), benchmark head 890a533e86320449baf977a9d7363e7c75ce933f, output [artifact 18280935450](https://github.com/wvsever/IceCrisis/actions/runs/52845832830/artifacts/18280935450), ZIP SHA-256 5948b7a1b11243e6e4eacb86418b02fe79bd640eab2dced10db1d58e5a061d5a. Verified downloaded ZIP, CRC, all 144 original PNG hashes and 72 independent decoded RGB comparisons at 512×512.

| Trial | Control seconds | Candidate seconds | Identical pairs | Mean RGB MAE (8-bit units) | Max channel delta |
| --- | ---: | ---: | ---: | ---: | ---: |
| Denoising off | 61.416 | 22.695 | 0/24 | 2.1253 | 183 |
| FAST prefilter | 60.887 | 29.020 | 0/24 | 0.3453 | 71 |
| Relaxed adaptive | 60.454 | 60.274 | 24/24 | 0 | 0 |

Denoising off reduces time 63.0% but visibly introduces noise in the Frost face coat and clay forepaw. FAST reduces time 52.3%; the two inspected full-resolution views preserve broad form but differ in subtle coat shading and edges. Relaxed adaptive reduces time only 0.3%; its pixel identity does not establish a useful speedup. Keep eight samples and ACCURATE prefilter for qualification. FAST is the preferred explicit diagnostic preview, not acceptance evidence; denoising off is not a supported inspection profile. Findings apply to the historical matched masters, not new revisions or hardware generally.

## Saved-master inspection entry point

The optional `pb11_inspect_saved.py` entry point reuses the benchmark's exact revision and SHA-256-bound input resolution, without regenerating the model or altering the canonical PB-11 assembly. The default `reference` profile calls the original renderer (ACCURATE prefilter); explicitly choose `fast-preview` for FAST. Both retain eight samples, four CPU slots, seed zero, neutral cameras/lights, 512×512 RGB PNGs and standard adaptive settings. Neither standalone report grants qualification, artistic acceptance or stage promotion. Outputs use profile-specific directories, a distinct `inspection.json` manifest and noncanonical evidence profile identifiers. Never copy preview files into the original assembly evidence. Both profiles require the paired immutable source assembly even if only one variant is selected.

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 \
  -P games/arctic-leap/factory/pb11_inspect_saved.py -- \
  --expected-head "$(git rev-parse HEAD)" \
  --source-head 5fed6fa04f7a75893c827d785e270477f853a407 \
  --assembly-root /tmp/pb11-assembly \
  --out /tmp/inspection/fast-preview --profile fast-preview --variant frost
```

Omit `--profile` for reference and use an output directory named `reference`. The manual inspection-profiles workflow suite exercises both on the same saved masters and verifies manifest separation, inventory, image hashes and matching camera/light metadata. It is not a production pipeline change. The new entry point has not yet been qualified by its hosted execution. The pinned source artifact expires January 29, 2027; replace only with reviewed immutable evidence.
