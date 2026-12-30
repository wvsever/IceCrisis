# VPT-01K — Browser capture performance

## Historical baseline (2026-12-30)

GitHub Actions run creation to completion and summed started/completed job durations, in seconds. These are historical operational observations, not matched benchmarks. Do not equate summed execution with billed minutes or subtract it from wall time to obtain queue delay (jobs can overlap).

| Run | Wall s | Runner s | WebGPU adapter step s | WebGL2 adapter step s | Build artifact bytes | Capture artifact bytes (GPU / GL2) |
|---|---:|---:|---:|---:|---:|---:|
| [52764879608](https://github.com/wvsever/IceCrisis/actions/runs/52764879608) | 830 | 238 | 77 | 39 | 12818329 | 8523171 / 8765611 |
| [52764433135](https://github.com/wvsever/IceCrisis/actions/runs/52764433135) | 852 | 178 | 53 | 34 | 12818327 | 8541535 / 8782113 |
| [52764287651](https://github.com/wvsever/IceCrisis/actions/runs/52764287651) | 839 | 187 | 67 | 33 | 12818329 | 8523171 / 8765611 |
| [52764020779](https://github.com/wvsever/IceCrisis/actions/runs/52764020779) | 299 | 192 | 55 | 50 | 12818329 | 8523173 / 8765611 |
| [52759831722](https://github.com/wvsever/IceCrisis/actions/runs/52759831722) | 185 | 196 | 43 | 44 | 12816702 | 8523173 / 8765611 |

Run 52764879608: plan finished 14:05:55 UTC, build started 14:09:13; build finished 14:09:33 and WebGPU lane started 14:09:56. Build step 4s, npm 3s per lane, Chromium install 14s GPU / 22s GL2. Run [52764424381](https://github.com/wvsever/IceCrisis/actions/runs/52764424381) failed the locomotion adapter after 79s; engine, anatomy slice and environment lanes succeeded independently. Run [52774825296](https://github.com/wvsever/IceCrisis/actions/runs/52774825296) failed during build, before browser execution. Do not count failed/partial cases as equivalent successful captures.

## First increment

The capture engine reuses the already computed full static inventory for the initial asset check; the stage receipt is independently read and matched to that inventory. The pre-delivery gate still hashes every actual response, but uses the verified digest instead of hashing the identical buffer a second time. Browser response-body receipts and final independent disk inventory are unchanged. No caching of unverified bytes, context reuse or change to readiness, screenshot or repeatability assertions.

Each capture session emits a separate capture-performance.json sidecar (including handled failures where possible). Monotonic wall timings cover static inventory, browser/context setup, combined game startup, loaded-asset verification, replay, captures, motion analysis, evidence and context closure. Each completed image records screenshot API time (includes CSS, compositor readback and PNG encoding), post-capture verification/write time and original byte size. Timing is excluded from deterministic receipts. Process and GPU memory, separate decode/compile timings, cache hit rate and per-process CPU time are not measured by this increment. A missing sidecar is a profiling gap, not evidence of failed visual verification.

## Next experiments and gates

1. Compare exact before/after builds at matched stage/model, backend, browser, viewport, seed, camera, light, quality, tick and runner class. Preserve original PNGs and compare every corresponding decoded image and SHA-256; inspect originals. Require independent fresh-context repeatability witnesses as today. Record queue gaps separately from job execution and distinguish cache hits/misses. Repeat samples with both backends; do not infer savings from historical different commits.
2. Investigate grouping compatible cases by immutable build/model/backend, viewport, DPR, scene seed, light, quality, replay and presentation configuration. Existing same-session multiple checkpoints are already batched. Cross-camera reuse needs an explicit deterministic capture-only camera switching contract, verified reset/presentation state and matched image comparison against fresh contexts; no production controls. Different stage, model, backend or incompatible simulation state must not share a session. Do not remove repeatability witnesses.
3. Investigate reducing runner allocations and Chromium dependency setup, coordinating workflow changes with VPT-01A. Compare current two-lane concurrency against bounded grouping; report both critical path and total runner execution. Do not add paid runners or disable dependencies without verified prerequisites.
4. Keep fast inspection as an explicitly selected subset of full-resolution cases; targeted regression is bounded and comprehensive retains all required cases and independent witnesses. Existing smoke resolution is explicitly distinct and never substitutes for qualification. Do not silently drop unsupported or failed cases. Keep comprehensive captures outside unrelated mandatory checks.

Acceptance remains open until exact-head CI, original matched screenshots and measured before/after resource results are available. No claimed speedup, artistic acceptance or production promotion.

## Second increment — CI resource telemetry and canonical PNG copies

Exact head `f91c752ce27d828b138c95e07bdd716ce52de328` (PR #730) passed both engine lanes in [run 52789201778](https://github.com/wvsever/IceCrisis/actions/runs/52789201778). Wall time was 572s; summed job execution 240s; WebGPU/WebGL2 capture steps 79s/57s; build artifact 12,820,922 bytes and GPU/GL2 artifacts 8,662,867/8,904,046 bytes. The last capture job completed at 16:18:16 UTC; the report job started at 16:23:40 UTC (324s later). These observations are not a controlled speedup comparison.

The CI engine witness no longer copies its four original PNGs into Playwright attachment files. Both independent capture directories, original PNGs, hashes, comparison assertions, JSON attachment and workflow evidence gates are preserved. Local runs retain image attachments. The workflow's existing verified deduplication remains necessary for older checkouts and other adapters.

Each session logs a bounded `[vpt-performance]` JSON line alongside the existing sidecar, with aggregated exclusive phase wall durations, completed image durations/bytes, Node-worker CPU deltas, RSS at entry/exit, and worker lifetime peak RSS. The lifetime peak may include earlier sessions in the same worker; these counters exclude Chromium, preview server and GPU. A context-close failure is now marked failed in the timing sidecar. Diagnostic logs do not establish image integrity or independent acceptance. Browser process-tree memory, cache effectiveness, runner grouping and controlled before/after image comparison remain open. The separately implemented diagnostic camera batching path is experimental; retain its fresh-context matching qualification before adopting it in catalogue workflows.
