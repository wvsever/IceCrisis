# PERF-03 — Last Bear Standing capture orchestration

Scope: browser process, context and capture timings only. No scene, renderer, model, resolution, quality, workflow allocation or REF protocol changes.

## Observed baseline

At main `c60b335dc0541822030876cdf76b85cbbddd7afa`, `e2e/still.mjs` launches Chromium once per case, two at a time (one for frame-speed measurements). Its comment explicitly notes slow software graphics cleanup after a page. Eight standard views therefore request eight launches. Arctic Leap's VPT already supports opt-in fixed-scene camera batching and fresh-context comparison; Ice Race, Arctic Rescue and Last Ice already capture multiple views within a browser. Do not copy their scene mutation paths across games.

The current Frost registry cites [run 52960226870](https://github.com/wvsever/IceCrisis/actions/runs/52960226870) with 12 runner minutes and 52,450,067 artifact bytes; the WebGPU anatomy job log reports 1.2 minutes of Playwright execution. This is context, not a Last Bear Standing measurement or evidence of any gain from this change.

## Experiment

`--reuse-browser` (or `LBS_REUSE_BROWSER=1`) retains one process per existing lane; each case uses a new context and page, ordinary game initialization and the existing screenshot/actual-backend verification. Every context is closed; a case or teardown failure discards its process and fails the command. No failed case is retried or omitted. Fresh processes remain the default because reusing a software GPU process may be slower or leak resources. The experiment is refused with more than 20 frames to avoid mixing process-warm measurements with independent graphics performance measurements.

The existing record.json includes an additive orchestration section: requested case IDs, mode, lane count, launch attempts, created contexts, per-case stage elapsed milliseconds, success, total elapsed milliseconds including Vite startup and browser teardown (excluding final record write and Vite shutdown), summed browser close milliseconds, sampled Node RSS and Node CPU time. Node statistics do NOT include Chromium/GPU subprocesses, and a sampled RSS peak is not an OS high-water mark. Per-lane durations overlap; never add them and call the result wall time. Failed stages may have incomplete timing fields.

## Matched comparison

From the repository root, with the Last Bear Standing and Ice Race dependencies and Chromium installed using the existing workflow's commands:

```sh
xvfb-run -a node docs/programme/baselines/baseline.mjs take /tmp/perf03-fresh last-bear-standing
LBS_REUSE_BROWSER=1 xvfb-run -a node docs/programme/baselines/baseline.mjs take /tmp/perf03-reuse last-bear-standing
node docs/programme/baselines/baseline.mjs compare /tmp/perf03-fresh /tmp/perf03-reuse
```

Use a clean exact checkout and distinct empty output directories. Both sets must pass the existing baseline checks; verify the eight case IDs, dimensions, actual backend and original PNGs using each part.json and record.json. Compare hashes and the existing pixel comparison, tick, draw counts and errors per ID; inspect originals for any material visual difference. Record browser version and runner, keep both original sets outside Git and compare elapsed times and process counts. Repeat in reversed order on the same runner class to control warmup effects. Use host/process-tree accounting for Chromium CPU and peak memory if available; the Node measurements alone are insufficient. No optimization is established by a lower theoretical number of launches or a single unpaired timing.

Expected structural result: eight launch attempts in fresh mode versus two successful initial launches in reuse mode (absent failure), eight independent contexts in both. This is a prediction, not a benchmark. Current status: experimental implementation merged in #1063; no matched browser run or measured speedup established yet. Keep the default unchanged until evidence supports enabling reuse. PERF-01 owns workflow allocation; PERF-04 owns runtime/device initialization; neither is changed here.

## Hosted matched experiment

Use [PERF-03 paired browser capture](../../../.github/workflows/perf03-browser-comparison.yml). This optional, single-runner workflow runs on changes to its own comparison files or by explicit dispatch, never on an ordinary unrelated PR or schedule. Choose fresh-first or reuse-first on dispatch. Both modes share one exact checkout, locked dependencies and browser installation, and run sequentially at the unchanged 1280x720 resolution. The existing baseline checks and comparison remain authoritative for image decoding and pixel differences; compare-orchestration.py additionally checks exact checkout, eight case IDs, dimensions, hashes, actual backend, deterministic render witnesses and launch/context ledgers. Synthetic unit tests check rejection paths, not visual equivalence.

The artifact includes both original sets, part/record JSON, pixel comparison output, environment and per-mode Linux process-tree samples using the existing VPT resource helper. RSS is sampled and sums shared pages, not physical GPU memory. Samples include the baseline driver, preview and browser descendants; do not claim physical GPU frame performance. A pair with failed or missing evidence is not a successful comparison. No default-mode change based on a single pair. Reverse the order for a second paired observation before deciding whether the experiment is worthwhile. No changes to normal REF admission or mandatory CI.
